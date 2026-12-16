import 'dotenv/config';
import express, { Request, Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  explainQuizConcept,
  extractGeminiError,
  extractNotesFromFile,
  generateQuizFromNotes,
  generateStudyPlanFromNotes,
} from './lib/geminiHandlers.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);

const app = express();
app.use(express.json({ limit: '12mb' }));

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ ok: true });
});

app.post('/api/ai/study-plan', async (req: Request, res: Response) => {
  try {
    const result = await generateStudyPlanFromNotes(req.body ?? {});
    res.status(result.status).json(result.payload);
  } catch (error) {
    console.error('Error generating study plan:', error);
    const err = extractGeminiError(error);
    res.status(err.status).json({ error: err.message });
  }
});

app.post('/api/ai/quiz', async (req: Request, res: Response) => {
  try {
    const result = await generateQuizFromNotes(req.body ?? {});
    res.status(result.status).json(result.payload);
  } catch (error) {
    console.error('Error generating quiz:', error);
    const err = extractGeminiError(error);
    res.status(err.status).json({ error: err.message });
  }
});

app.post('/api/ai/explain', async (req: Request, res: Response) => {
  try {
    const result = await explainQuizConcept(req.body ?? {});
    res.status(result.status).json(result.payload);
  } catch (error) {
    console.error('Error explaining concept:', error);
    const err = extractGeminiError(error);
    res.status(err.status).json({ error: err.message });
  }
});

app.post('/api/ai/extract-note', async (req: Request, res: Response) => {
  try {
    const result = await extractNotesFromFile(req.body ?? {});
    res.status(result.status).json(result.payload);
  } catch (error) {
    console.error('Error extracting notes from file:', error);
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
