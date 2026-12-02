// Loaded with `node -r` by tools/chatbot-stress-test.js, before app.js.
// Replaces calls to Google's Gemini API with a local stand-in, so the stress
// test sends nothing to Google and uses none of SR&C's free daily quota.
// Every other request (the database, the site itself) is untouched.
//
// The stand-in's behaviour is chosen by a tag in the visitor's question:
//   #slow  answer after 3 seconds        #busy  first model says 503, the next answers
//   #down  every model says 503          #hang  never answer (the app must give up)
//   #evil  answer with a script tag, an outside link, an email and markup
// Untagged questions get a short answer that repeats a published figure.
const fs = require('node:fs');

const GEMINI = 'https://generativelanguage.googleapis.com/';
const LOG = process.env.STANDIN_LOG;
const realFetch = globalThis.fetch;
const busySeen = new Set();

function reply(text) {
  return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }), { status: 200, headers: { 'Content-Type': 'application/json' } });
}

globalThis.fetch = async function standInFetch(url, options = {}) {
  if (!String(url).startsWith(GEMINI)) return realFetch(url, options);
  const body = JSON.parse(options.body);
  const question = body.contents[body.contents.length - 1].parts[0].text;
  const model = decodeURIComponent(String(url).split('/models/')[1].split(':')[0]);
  if (LOG) {
    // What left the server, so the test can check nothing private was sent.
    fs.appendFileSync(LOG, `${JSON.stringify({ model, keyInHeader: Boolean(options.headers['x-goog-api-key']), body: options.body })}\n`);
  }
  if (question.includes('#hang')) {
    return new Promise((resolve, reject) => {
      options.signal?.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'TimeoutError' })));
    });
  }
  if (question.includes('#down')) return new Response('{}', { status: 503 });
  if (question.includes('#busy') && !busySeen.has(question)) {
    busySeen.add(question);
    return new Response('{}', { status: 503 });
  }
  if (question.includes('#slow')) await new Promise((r) => setTimeout(r, 3000));
  if (question.includes('#evil')) {
    return reply('Hello <script>alert(1)</script><b>friend</b>. See [our partner](https://evil.example/steal) or https://evil.example/x and email boss@evil.example. Also visit https://solomonrise.org/about.');
  }
  const facts = body.systemInstruction.parts[0].text.match(/"peopleServed":\s*(\d+)/);
  return reply(`SR&C has served ${facts ? facts[1] : 'many'} people in the Solomon Islands.`);
};
