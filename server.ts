// LOCAL development / self-hosted server.
// On Vercel this file is NOT used – the functions in /api are used instead.
import 'dotenv/config';
import express, { Request, Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { explainAnswer, generateQuiz, generateStudyPlan } from './server/ai.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT || 3000);

const app = express();
app.use(express.json({ limit: '1mb' }));

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ ok: true });
});

app.post('/api/ai/study-plan', async (req: Request, res: Response) => {
  const result = await generateStudyPlan(req.body);
  res.status(result.status).json(result.body);
});

app.post('/api/ai/quiz', async (req: Request, res: Response) => {
  const result = await generateQuiz(req.body);
  res.status(result.status).json(result.body);
});

app.post('/api/ai/explain', async (req: Request, res: Response) => {
  const result = await explainAnswer(req.body);
  res.status(result.status).json(result.body);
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
    console.log(`LearnMate AI server running on http://localhost:${PORT}`);
  });
}

startServer();
