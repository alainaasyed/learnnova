import type { IncomingMessage, ServerResponse } from 'node:http';
import { generateQuizFromNotes } from '../../lib/geminiHandlers.js';
import { handleVercelAiRoute } from '../../lib/vercelHttp.js';

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  await handleVercelAiRoute(req, res, generateQuizFromNotes);
}
