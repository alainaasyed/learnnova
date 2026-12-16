import type { VercelRequest, VercelResponse } from '@vercel/node';
import { generateStudyPlan } from '../../server/ai.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }
  const result = await generateStudyPlan(req.body);
  res.status(result.status).json(result.body);
}
