import { SCHEMA_SQL } from './schema.js';

// Idempotent schema bootstrap, cached per isolate so the cost is
// paid once per cold start. Every API route calls this first.
let ready = null;

export async function ensureSchema(env) {
  if (!ready) {
    ready = (async () => {
      // strip comments FIRST (a comment may contain a semicolon),
      // then split into individual statements
      const noComments = SCHEMA_SQL.replace(/--[^\n]*/g, '');
      const stmts = noComments
        .split(';')
        .map((s) => s.trim())
        .filter((s) => s.length > 0);
      for (const s of stmts) {
        await env.DB.prepare(s).run();
      }
    })().catch((e) => {
      ready = null; // allow retry on next request
      throw e;
    });
  }
  await ready;
}
