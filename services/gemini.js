// One place that calls Google's Gemini API, used by the homepage chat
// (services/publicChatbot.js) and "Draft with AI" (services/replyDraft.js).
//
// Google's newest model is sometimes overloaded and answers 503 "high demand"
// for hours (it did on 2026-12-01, so the live chat said "unavailable"). When
// a model is busy, missing or rate-limited, the next one in the list is tried.
// The key never leaves the server.

const FALLBACKS = ['gemini-flash-latest', 'gemini-flash-lite-latest', 'gemini-3.7-flash'];
const TRY_NEXT = new Set([404, 429, 500, 503]);
// An overloaded model can also hang instead of answering 503, so each model
// gets a share of the time and a slow one makes way for the next.
const PER_MODEL_MS = 6000;

function models() {
  return [...new Set([process.env.GEMINI_MODEL || 'gemini-3.8-flash', ...FALLBACKS])];
}

// Sends one generateContent request body and returns Google's JSON reply.
// Throws an Error with statusCode when every model fails. The provider's
// response body is never included: it can echo the prompt.
async function generate(body, { timeoutMs = 25000 } = {}) {
  const deadline = Date.now() + timeoutMs;
  let lastStatus = 0;
  for (const model of models()) {
    const left = deadline - Date.now();
    if (left < 1000) break;
    let response;
    try {
      response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(Math.min(left, PER_MODEL_MS)),
      });
    } catch (error) {
      if (error.name !== 'TimeoutError' && error.name !== 'AbortError') throw error;
      lastStatus = 504; // this model was too slow; try the next
      continue;
    }
    if (response.ok) return response.json();
    lastStatus = response.status;
    if (!TRY_NEXT.has(response.status)) break; // a bad key or request fails the same on every model
  }
  const error = new Error('Gemini request failed.');
  error.statusCode = lastStatus;
  throw error;
}

module.exports = { generate, models };
