// Standalone Cloudflare Worker with a daily Cron Trigger.
// It calls the Pages Functions admin endpoint that sends due
// birthday-reminder emails. Deploy separately from the Pages
// project (Pages Functions have no cron trigger of their own).
//
// Deploy:
//   cd cron-worker
//   npm i -g wrangler && wrangler login
//   wrangler secret put ADMIN_TOKEN      (same value as the Pages secret)
//   wrangler secret put ADMIN_API_URL    (e.g. https://momentandmail.pages.dev)
//   wrangler deploy

export default {
  async scheduled(event, env, ctx) {
    const base = String(env.ADMIN_API_URL || '').replace(/\/+$/, '');
    if (!base || !env.ADMIN_TOKEN) {
      console.log('reminder cron: ADMIN_API_URL / ADMIN_TOKEN not configured — skipping run');
      return;
    }
    try {
      const r = await fetch(base + '/api/admin/reminders', {
        method: 'POST',
        headers: {
          'Authorization': 'Bearer ' + env.ADMIN_TOKEN,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ action: 'send-due' }),
      });
      const body = await r.text();
      console.log('reminder cron run: status=' + r.status + ' body=' + body);
    } catch (e) {
      console.log('reminder cron failed: ' + e);
    }
  },
};
