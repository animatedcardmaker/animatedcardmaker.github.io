// GET /api/health — capability probe used by the frontend to decide
// between "connected" mode (server key verification, reminders,
// optional saved-card sync) and honest local-preview fallback mode.

import { ensureSchema } from '../../src/db.js';
import { json } from '../../src/http.js';

export async function onRequestGet(ctx) {
  const { env } = ctx;
  try {
    await ensureSchema(env);
  } catch (e) {
    return json(503, { ok: false, error: 'database_unavailable' });
  }
  return json(200, {
    ok: true,
    service: 'momentandmail-api',
    savedCardsSync: env.ENABLE_SAVED_CARDS_SYNC === 'true',
  });
}
