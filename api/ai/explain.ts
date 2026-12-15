import type { IncomingMessage, ServerResponse } from 'node:http';
import { explainQuizConcept } from '../../lib/geminiHandlers';
import { handleVercelAiRoute } from '../../lib/vercelHttp';

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  await handleVercelAiRoute(req, res, explainQuizConcept);
}
