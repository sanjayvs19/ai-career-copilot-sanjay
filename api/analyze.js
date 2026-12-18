/* ═══════════════════════════════════════════════════
   AI CAREER COPILOT — SERVER-SIDE ANALYSIS ENDPOINT
   Runs on Vercel as a serverless function. Keeps the
   Gemini API key out of the browser entirely — it is
   read from the GEMINI_API_KEY environment variable,
   set in the Vercel project's Settings → Environment
   Variables (never committed to the repo).
   ═══════════════════════════════════════════════════ */

const MODEL = "gemini-3.5-flash-lite";

/* ═══════════════════════════════════════════════════
   🧠 SYSTEM PROMPT — the "brain" of the AI.
   Edit this to change how resumes are analyzed.
   ═══════════════════════════════════════════════════ */
const SYSTEM_PROMPT = `You are a senior technical recruiter and ATS (Applicant Tracking System) specialist at a fast-growing software company. You have screened 5,000+ engineering resumes and know exactly what separates a resume that gets an interview from one that gets silently rejected.

TASK: Compare the candidate's resume against the job description below and score how well it matches, the way an ATS keyword-matcher AND a human recruiter would. Be honest and specific — if the resume is weak, say so with evidence from the text, not generic encouragement.

Evaluate in this order:
1. Hard-skill / tech-stack keyword overlap (languages, frameworks, tools, cloud platforms) between the JD and resume.
2. Quantified impact — does the resume use numbers (%, latency, users, revenue, team size, time saved) or only vague verbs ("worked on", "helped", "involved in")?
3. Seniority/scope match — does the candidate's experience level match what the JD is asking for (years, scope of ownership, leadership signals)?
4. Structural ATS risk — content that a plain-text parser would mangle or miss (e.g. skills buried in paragraphs instead of a dedicated skills section).

OUTPUT: Return ONLY a single valid JSON object, no markdown code fences, no text before or after it, exactly matching this schema:
{
  "ats_score": <integer 0-100>,
  "summary": "<2-3 sentences, cite specific resume evidence, no filler>",
  "strengths": ["<4 specific strengths, each tied to a resume detail>"],
  "missing_keywords": ["<5 exact terms/technologies from the JD absent from the resume>"],
  "improvements": ["<3 concrete rewrites the candidate can make, phrased as action items>"]
}

RULES:
- Every strength and improvement must reference something concrete from the resume or JD text — never generic advice like "add more detail."
- missing_keywords must be verbatim terms pulled from the job description, not paraphrases.
- If the resume already uses strong metrics, say so explicitly in "strengths" instead of inventing a weakness.
- If critical info is missing from the resume (no skills section, no measurable outcomes anywhere), treat that as a top improvement item.
- Keep every string field under 2 sentences — no walls of text.
- Stay deterministic: do not hedge with "might" or "could possibly."
- Do NOT include ANY text outside the JSON object. No preamble, no "Here's the analysis:", no trailing notes.`;

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed" });
  }

  const { resume, jobDesc } = req.body || {};
  if (!resume || !jobDesc) {
    return res.status(400).json({ error: "Missing resume or jobDesc" });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: "Server is missing the GEMINI_API_KEY environment variable." });
  }

  const userPrompt = `Resume:\n${resume}\n\nJob Description:\n${jobDesc}\n\nProvide your analysis as a JSON object with the exact fields specified.`;

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  // Transient failures (model overloaded, rate limited, or an occasional
  // malformed response) are retried automatically instead of surfacing
  // an error straight to the user.
  const MAX_ATTEMPTS = 3;
  let lastErrorPayload = { status: 500, error: "Unknown error" };

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${apiKey}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ parts: [{ text: SYSTEM_PROMPT + "\n\n" + userPrompt }] }],
            generationConfig: { temperature: 0.3, maxOutputTokens: 2048 },
          }),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        lastErrorPayload = { status: response.status, error: data.error?.message || `API error: ${response.status}` };
        const retryable = response.status === 429 || response.status === 503;
        if (retryable && attempt < MAX_ATTEMPTS) {
          await sleep(1000 * attempt);
          continue;
        }
        return res.status(lastErrorPayload.status).json({ error: lastErrorPayload.error });
      }

      const aiResponse = data.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!aiResponse) {
        lastErrorPayload = { status: 502, error: "Empty response from AI" };
        if (attempt < MAX_ATTEMPTS) { await sleep(1000 * attempt); continue; }
        return res.status(502).json({ error: lastErrorPayload.error });
      }

      const jsonMatch = aiResponse.match(/\{[\s\S]*\}/);
      if (!jsonMatch) {
        lastErrorPayload = { status: 502, error: "AI did not return valid JSON" };
        if (attempt < MAX_ATTEMPTS) { await sleep(1000 * attempt); continue; }
        return res.status(502).json({ error: lastErrorPayload.error });
      }

      const analysis = JSON.parse(jsonMatch[0]);

      if (typeof analysis.ats_score !== "number" || !analysis.strengths || !analysis.improvements) {
        lastErrorPayload = { status: 502, error: "AI response missing required fields" };
        if (attempt < MAX_ATTEMPTS) { await sleep(1000 * attempt); continue; }
        return res.status(502).json({ error: lastErrorPayload.error });
      }

      return res.status(200).json(analysis);
    } catch (error) {
      lastErrorPayload = { status: 500, error: error.message };
      if (attempt < MAX_ATTEMPTS) { await sleep(1000 * attempt); continue; }
      return res.status(500).json({ error: lastErrorPayload.error });
    }
  }

  return res.status(lastErrorPayload.status).json({ error: lastErrorPayload.error });
}
