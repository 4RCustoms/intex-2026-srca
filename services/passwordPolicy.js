// Staff password rules, checked on our own server: nothing is sent to an
// outside service. Why: the most common passwords are the first ones a
// guesser tries, and length alone lets "password1234" through.
const MIN_LENGTH = 12;

// Common passwords of 12+ characters (shorter ones already fail the length
// rule). Compared in lower case.
const COMMON = new Set([
  'password1234', 'password12345', 'password123456', 'passwordpassword', 'password1234!',
  '123456789012', '1234567890123', '12345678901234', '123123123123', '111111111111', '000000000000',
  '123456123456', '121212121212', '1234567890qw', '1234qwerasdf', 'qwerty123456', 'qwertyuiop12',
  'qwertyuiopas', 'qwertyqwerty', 'qwerty12345678', '1q2w3e4r5t6y', 'q1w2e3r4t5y6', '1qaz2wsx3edc',
  'zaq12wsxcde3', 'asdfghjkl123', 'asdfasdfasdf', 'abcdefghijkl', 'abc123abc123', 'iloveyou1234',
  'welcome12345', 'welcome123456', 'letmein12345', 'changeme1234', 'admin1234567', 'administrator',
  'football1234', 'baseball1234', 'superman1234', 'sunshine1234', 'princess1234', 'starwars1234',
  'trustno1trustno1', 'monkey123456', 'dragon123456', 'michael12345', 'jennifer1234', 'whatever1234',
]);

// Words that make a password easy to guess for this site in particular.
const WEAK_PARTS = ['password', 'passw0rd', 'qwerty', 'letmein', 'welcome', 'changeme', 'admin', 'srca', 'solomon', 'honiara', '123456', 'abcdef'];

// Returns a message to show, or null when the password is fine.
function check(password, { email = '', fullName = '' } = {}) {
  const pw = String(password || '');
  const lower = pw.toLowerCase();
  if (pw.length < MIN_LENGTH) return `Use at least ${MIN_LENGTH} characters.`;
  if (COMMON.has(lower)) return 'That is one of the most common passwords. Choose another.';
  const part = WEAK_PARTS.find((w) => lower.includes(w));
  if (part) return `Do not use "${part}" in a password; guessers try it first.`;
  // Why: Your own name or email is the next thing a guesser tries.
  const own = [String(email).split('@')[0], ...String(fullName).split(/\s+/)].map((s) => s.toLowerCase()).filter((s) => s.length >= 4);
  if (own.some((s) => lower.includes(s))) return 'Do not use your own name or email in your password.';
  if (new Set(lower).size <= 3) return 'Use more different characters; repeating a few is easy to guess.';
  return null;
}

module.exports = { MIN_LENGTH, check };
