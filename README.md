# LearnMate AI

Paste your notes → get a personalised study plan and practice quizzes (React + Firebase + Gemini).

## Project structure
```
api/            Vercel serverless functions (used when deployed on Vercel)
server/ai.ts    ALL Gemini logic lives here (shared by api/ and server.ts)
server.ts       Local development server only
src/            React frontend (components, lib/firebase, types)
firestore.rules Database security rules
vercel.json     Vercel settings
```

## Run locally
1. `npm install`
2. Copy `.env.example` to `.env` and paste your `GEMINI_API_KEY` (https://aistudio.google.com/apikey)
3. `npm run dev` → open http://localhost:3000

## Deploy on Vercel
1. Push this repo to GitHub, then import it in Vercel (Add New → Project).
2. Vercel → Project → Settings → Environment Variables → add `GEMINI_API_KEY` → **Redeploy**.
3. Firebase Console → Authentication → Settings → Authorized domains → add your `*.vercel.app` domain.
4. Firebase Console → Authentication → Sign-in method → make sure **Google** is enabled.
5. Firebase Console → Firestore → Rules → paste the contents of `firestore.rules` → Publish.

## Common errors
| Message | Fix |
|---|---|
| "AI service key is missing" | Add `GEMINI_API_KEY` (`.env` locally / Vercel env vars), then redeploy |
| "Sign-in is not yet authorized for …" | Add the domain in Firebase → Authorized domains |
| "Missing or insufficient permissions" | Publish `firestore.rules` in the Firebase console |
| API returns 404 on Vercel | Check the `api/` folder was uploaded with its sub-folder `ai/` |
