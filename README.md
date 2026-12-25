# AI Career Copilot

An AI-powered resume analyzer that compares a resume against a job description and returns an ATS match score, strengths, missing keywords, and actionable improvements — powered by Google's Gemini API.

**Live demo:** https://ai-career-copilot-sanjay.vercel.app

## Features

- Paste a resume and job description, or **upload a resume as a PDF** (extracted client-side with `pdf.js`)
- ATS match score (0-100) with a visual score ring
- Specific strengths, missing keywords, and concrete improvement suggestions
- System prompt tuned for a **technical-recruiter persona** — focuses on tech-stack keyword overlap, quantified impact, and ATS structural risk, rather than generic feedback
- Automatic retry with backoff on transient API errors (rate limits, momentary overload)
- Clear, friendly messaging when the free-tier rate limit is hit

## Architecture

```
Browser (index.html)  →  /api/analyze (Vercel serverless function)  →  Google Gemini API
```

The Gemini API key is **never exposed to the browser**. `index.html` only ever talks to this project's own `/api/analyze` endpoint; that serverless function reads the key from the `GEMINI_API_KEY` environment variable and is the only part of the app that ever calls Gemini directly.

## Project structure

```
index.html        Frontend UI (resume/JD input, PDF upload, results display)
api/analyze.js    Serverless function: holds the system prompt, calls Gemini, validates the response
package.json      Declares this as an ES module project
.env.example      Template for the required environment variable
.gitignore        Excludes .env (real key) from version control
```

## Setup

1. Clone the repo and install nothing extra — there are no npm dependencies.
2. Get a free Gemini API key from [aistudio.google.com](https://aistudio.google.com).
3. Copy `.env.example` to `.env` and set your key:
   ```
   GEMINI_API_KEY=your_actual_key_here
   ```
4. Deploy to [Vercel](https://vercel.com):
   - Import this repo
   - Framework preset: **Other**
   - Add an environment variable `GEMINI_API_KEY` with your key under **Project Settings → Environment Variables**
   - Deploy

Vercel auto-detects `api/analyze.js` as a serverless function — no extra configuration needed.

## Tech stack

- Vanilla HTML/CSS/JavaScript (no framework — a single-page tool doesn't need one)
- Node.js serverless function (Vercel)
- Google Gemini API (`gemini-3.5-flash-lite`)
- [pdf.js](https://mozilla.github.io/pdf.js/) for client-side PDF text extraction

## Notes

Built as part of the ApnoAI AI/ML internship track. AI (Claude) was used to engineer and debug the system prompt, design the server-side key-hiding architecture, and add PDF upload support.
