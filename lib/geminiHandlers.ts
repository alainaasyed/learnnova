import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const PRIMARY_MODEL = 'gemini-4-hydrogen';
const FALLBACK_MODEL = 'gemini-3.5-flash-lite';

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

function isTransientDemandError(error: unknown): boolean {
  const raw = error instanceof Error ? error.message : String(error);
  const status = (error as { status?: number })?.status;
  return (
    status === 503 ||
    status === 500 ||
    raw.includes('503') ||
    raw.includes('UNAVAILABLE') ||
    raw.includes('high demand')
  );
}

function isQuotaError(error: unknown): boolean {
  const raw = error instanceof Error ? error.message : String(error);
  const status = (error as { status?: number })?.status;
  return status === 429 || raw.includes('429') || raw.includes('RESOURCE_EXHAUSTED');
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function generateWithResilience(
  ai: GoogleGenAI,
  params: {
    contents: unknown;
    config?: Record<string, unknown>;
  }
) {
  let lastError: unknown;

  // Try primary model with brief exponential backoff on 503 spikes
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      return await ai.models.generateContent({
        model: PRIMARY_MODEL,
        contents: params.contents as never,
        config: {
          ...(params.config ?? {}),
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        } as never,
      });
    } catch (error) {
      lastError = error;
      if (isQuotaError(error)) {
        break;
      }
      if (!isTransientDemandError(error)) {
        throw error;
      }
      if (attempt === 0) {
        await sleep(600);
      }
    }
  }

  // Fallback to gemini-3.5-flash-lite on quota exhaustion or temporary demand spikes
  if (isQuotaError(lastError) || isTransientDemandError(lastError)) {
    return await ai.models.generateContent({
      model: FALLBACK_MODEL,
      contents: params.contents as never,
      config: params.config as never,
    });
  }

  throw lastError;
}

export function clampString(val: unknown, fallback: string, maxLen: number): string {
  if (typeof val !== 'string') return fallback;
  const trimmed = val.trim();
  if (!trimmed) return fallback;
  return trimmed.slice(0, maxLen);
}

function safeParseJson(rawText: string | undefined): Record<string, unknown> {
  const trimmed = (rawText ?? '{}').trim();
  const stripped = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  return JSON.parse(stripped || '{}') as Record<string, unknown>;
}

export function extractGeminiError(error: unknown): { status: number; message: string } {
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
      message:
        'Free-tier daily Gemini API quota reached. Select a billing-enabled API key in Settings > Secrets to raise your quota, or try again after the daily reset.',
    };
  }
  if (raw.includes('503') || raw.includes('UNAVAILABLE') || raw.includes('high demand')) {
    return {
      status: 503,
      message: 'The AI model is experiencing high demand right now. Please try again in a few seconds.',
    };
  }
  if (raw.includes('NOT_FOUND') || raw.includes('404')) {
    return {
      status: 502,
      message: 'The configured AI model is unavailable right now.',
    };
  }
  return {
    status: 500,
    message: 'Unable to process AI request right now. Please try again.',
  };
}

export async function generateStudyPlanFromNotes(body: Record<string, unknown>) {
  const { noteTitle, subject, content, pace = 'balanced', customGoal } = body ?? {};
  if (typeof content !== 'string' || content.trim().length < 20) {
    return {
      status: 400,
      payload: { error: 'Please provide at least 20 characters of study notes.' },
    };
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
  const response = await generateWithResilience(ai, {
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

  const parsed = safeParseJson(response.text);
  const rawSessions = Array.isArray(parsed.sessions) ? parsed.sessions.slice(0, 14) : [];
  if (rawSessions.length === 0) {
    return {
      status: 502,
      payload: { error: 'The model returned an empty study plan. Please try again.' },
    };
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
        ? s.tasks.slice(0, 6).map((t) => clampString(t, 'Review core concepts from notes', 240))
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
    payload: {
      title: clampString(parsed.title, `${safeTitle} — Study Plan`, 160),
      goal: clampString(parsed.goal, `Master key ideas from ${safeTitle}.`, 500),
      pace: safePace,
      totalMinutes: Math.min(10000, Math.max(1, computedMinutes)),
      keyConcepts,
      sessions,
    },
  };
}

export async function generateQuizFromNotes(body: Record<string, unknown>) {
  const {
    noteTitle,
    subject,
    content,
    questionCount = 5,
    difficulty = 'intermediate',
    focusTopic,
  } = body ?? {};
  if (typeof content !== 'string' || content.trim().length < 20) {
    return {
      status: 400,
      payload: { error: 'Please provide at least 20 characters of study notes.' },
    };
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
  const response = await generateWithResilience(ai, {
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

  const parsed = safeParseJson(response.text);
  const rawQuestions = Array.isArray(parsed.questions) ? parsed.questions.slice(0, 20) : [];
  if (rawQuestions.length === 0) {
    return {
      status: 502,
      payload: { error: 'The model could not generate quiz questions from those notes.' },
    };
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
      explanation: clampString(
        q.explanation,
        'Refer back to the core mechanism in your notes.',
        500
      ),
      topicTag: clampString(q.topicTag, safeSubject, 50),
    };
  });

  return {
    status: 200,
    payload: {
      title: clampString(parsed.title, `${safeTitle} — Practice Quiz`, 160),
      difficulty: safeDifficulty,
      questionCount: questions.length,
      questions,
    },
  };
}

export async function explainQuizConcept(body: Record<string, unknown>) {
  const { noteContent, questionPrompt, selectedOption, correctOption, followUp } = body ?? {};
  if (typeof questionPrompt !== 'string' || !questionPrompt.trim()) {
    return {
      status: 400,
      payload: { error: 'Missing question context for explanation.' },
    };
  }

  const safeNotes = typeof noteContent === 'string' ? noteContent.trim().slice(0, 20000) : '';
  const ai = getAiClient();
  const response = await generateWithResilience(ai, {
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
    },
  });

  return {
    status: 200,
    payload: {
      explanation: (response.text ?? 'Review this concept in your notes for full details.').trim(),
    },
  };
}

const ALLOWED_EXTRACT_MIME_TYPES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
]);

export async function extractNotesFromFile(body: Record<string, unknown>) {
  const { fileName, mimeType, base64Data } = body ?? {};
  if (typeof mimeType !== 'string' || !ALLOWED_EXTRACT_MIME_TYPES.has(mimeType)) {
    return {
      status: 400,
      payload: {
        error: 'Unsupported file type. Upload a PDF, PNG, JPG, WEBP, TXT, or Markdown file.',
      },
    };
  }
  if (typeof base64Data !== 'string' || base64Data.length < 16) {
    return {
      status: 400,
      payload: { error: 'Uploaded file appears empty or unreadable.' },
    };
  }
  if (base64Data.length > 11_000_000) {
    return {
      status: 413,
      payload: { error: 'File is too large. Please keep uploaded PDFs and images under 8 MB.' },
    };
  }

  const fallbackName =
    typeof fileName === 'string' && fileName.trim()
      ? fileName
          .replace(/\.[^.]+$/, '')
          .replace(/[_-]+/g, ' ')
          .trim()
          .slice(0, 140)
      : 'Uploaded Study Notes';

  const ai = getAiClient();
  const response = await generateWithResilience(ai, {
    contents: {
      parts: [
        {
          inlineData: {
            mimeType,
            data: base64Data,
          },
        },
        {
          text: `Extract and transcribe all study notes, lecture content, definitions, formulas, and key points from this file (${fallbackName}).
Organize the extracted text cleanly with headings and bullet points so a student can study directly from it and generate quizzes.`,
        },
      ],
    },
    config: {
      systemInstruction:
        'You are an accurate academic transcription assistant. Preserve all factual details, formulas, and terminology from the document cleanly without inventing extra facts.',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          title: {
            type: Type.STRING,
            description: 'Concise descriptive title for these notes under 120 characters.',
          },
          subject: {
            type: Type.STRING,
            description: 'Academic subject or course topic under 60 characters.',
          },
          content: {
            type: Type.STRING,
            description: 'Complete extracted study notes in clean Markdown/plain text.',
          },
        },
        required: ['title', 'subject', 'content'],
      },
    },
  });

  const parsed = safeParseJson(response.text);
  const extractedContent = clampString(parsed.content, '', 45000);
  if (extractedContent.length < 10) {
    return {
      status: 422,
      payload: {
        error: 'Could not extract readable study text from that file. Try a clearer image or text PDF.',
      },
    };
  }

  return {
    status: 200,
    payload: {
      title: clampString(parsed.title, fallbackName, 160),
      subject: clampString(parsed.subject, 'Uploaded Notes', 80),
      content: extractedContent,
    },
  };
}
