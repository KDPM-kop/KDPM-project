/**
 * Small in-memory rate limits. A visitor's IP address can be faked, so
 * anything that matters also needs a limit that doesn't depend on it.
 */
const hits = new Map(); // key -> { times, windowMs }

const recentHits = (key, windowMs) =>
  (hits.get(key)?.times || []).filter((t) => Date.now() - t < windowMs);

function recordHit(key, windowMs) {
  hits.set(key, { times: [...recentHits(key, windowMs), Date.now()], windowMs });
}

const isOver = (key, limit, windowMs) => recentHits(key, windowMs).length >= limit;

// Forget old entries so made-up addresses can't fill the memory
setInterval(() => {
  for (const [key, { windowMs }] of hits) if (!recentHits(key, windowMs).length) hits.delete(key);
}, 10 * 60 * 1000).unref();

module.exports = { recordHit, isOver };
