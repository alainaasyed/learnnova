import type { IncomingMessage, ServerResponse } from 'node:http';
import { extractGeminiError } from './geminiHandlers.js';

type NodeReq = IncomingMessage & { body?: unknown };

export async function readJsonBody(req: NodeReq): Promise<Record<string, unknown>> {
  if (typeof req.body === 'string') {
    const trimmed = req.body.trim();
    return trimmed ? (JSON.parse(trimmed) as Record<string, unknown>) : {};
  }
  if (req.body && typeof req.body === 'object') {
    return req.body as Record<string, unknown>;
  }
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};
  return JSON.parse(raw) as Record<string, unknown>;
}

export function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

export async function handleVercelAiRoute(
  req: NodeReq,
  res: ServerResponse,
  handler: (body: Record<string, unknown>) => Promise<{ status: number; payload: unknown }>
): Promise<void> {
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Method not allowed' });
    return;
  }
  try {
    const body = await readJsonBody(req);
    const result = await handler(body);
    sendJson(res, result.status, result.payload);
  } catch (error) {
    console.error('Vercel AI route error:', error);
    const err = extractGeminiError(error);
    sendJson(res, err.status, { error: err.message });
  }
}
