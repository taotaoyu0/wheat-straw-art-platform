// Sliding-window failure counter, shared by the auth endpoints and the business API.
//
// Only refusals are counted, and any accepted request clears the window. That is what keeps a guard
// on a public demo form: a visitor who mistypes twice and then succeeds arrives at a clean slate,
// while a script that never produces a valid request accumulates until it is locked out. A shared
// counter without the clear-on-success rule would punish the careful visitor for somebody else's
// noise on the same address.
//
// The key is supplied by the caller and is a best-guess client identity, not a trusted one. Behind a
// hosted runtime each function instance counts on its own, so this limits casual abuse, not a
// determined attacker.

function createThrottle({ windowMs, max }) {
  const hits = new Map(); // key -> { count, resetAt }
  const now = () => Date.now();

  function sweep(at) {
    const stamp = at || now();
    for (const [key, entry] of hits) if (entry.resetAt <= stamp) hits.delete(key);
  }

  function blocked(key) {
    sweep();
    const entry = hits.get(key);
    if (!entry) return { blocked: false, remaining: max };
    return {
      blocked: entry.count >= max,
      remaining: Math.max(0, max - entry.count),
      retryAfterMs: Math.max(0, entry.resetAt - now()),
    };
  }

  function noteFailure(key) {
    const stamp = now();
    const entry = hits.get(key);
    if (!entry || entry.resetAt <= stamp) hits.set(key, { count: 1, resetAt: stamp + windowMs });
    else entry.count += 1;
  }

  function clearFailures(key) {
    hits.delete(key);
  }

  function stats() {
    sweep();
    let counted = 0;
    for (const entry of hits.values()) counted += entry.count;
    return { keys: hits.size, failures: counted };
  }

  function reset() {
    hits.clear();
  }

  return { blocked, noteFailure, clearFailures, sweep, stats, reset, windowMs, max };
}

module.exports = { createThrottle };
