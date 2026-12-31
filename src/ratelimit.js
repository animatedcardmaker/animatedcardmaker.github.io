// Fixed-window rate limiting stored in D1 (works across all
// Pages Function isolates, unlike in-memory maps).
//
// Fails OPEN if the database errors: a broken limiter should not
// take the whole site down. The webhook endpoints are additionally
// protected by a secret token, and key guessing is impractical
// (16 random chars from a 31-symbol alphabet).

export async function checkRate(db, bucket, ip, limit, windowSec) {
  const now = Math.floor(Date.now() / 1000);
  const ws = Math.floor(now / windowSec) * windowSec;
  try {
    const r = await db
      .prepare(
        'INSERT INTO rate_limits (bucket, ip, window_start, count) VALUES (?,?,?,1) ' +
        'ON CONFLICT(bucket, ip, window_start) DO UPDATE SET count = count + 1 ' +
        'RETURNING count'
      )
      .bind(bucket, ip, ws)
      .first();
    // occasional opportunistic cleanup of stale windows
    if (Math.random() < 0.05) {
      await db.prepare('DELETE FROM rate_limits WHERE window_start < ?')
        .bind(ws - windowSec * 4).run();
    }
    return !r || r.count <= limit;
  } catch (e) {
    return true; // fail open
  }
}
