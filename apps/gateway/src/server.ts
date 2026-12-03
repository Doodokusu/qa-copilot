import { serve } from '@hono/node-server';
import { createGatewayApp } from './app.js';

const port = Number(process.env.PORT ?? 8787);
const allowedJiraOrigins = (process.env.JIRA_ALLOWED_ORIGINS ?? '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

const app = createGatewayApp({
  allowedJiraOrigins,
  corsOrigin: process.env.CORS_ORIGIN ?? 'http://localhost:4173',
  onAudit: (ev) => {
    // Yalnızca metadata (PAT veya ham bug içeriği ASLA yazılmaz)
    console.log(JSON.stringify({ level: 'audit', ...ev }));
  },
});

serve({ fetch: app.fetch, port }, () => {
  console.log(`QA Co-Pilot Gateway (stateless BFF) http://localhost:${port} üzerinde hazır.`);
});
