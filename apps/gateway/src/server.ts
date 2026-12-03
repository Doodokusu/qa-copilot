import { serve } from '@hono/node-server';
import { createGatewayApp } from './app.js';

const port = Number(process.env.PORT ?? 8787);
// Varsayılan yalnızca loopback; dış arayüze açmak için HOST'u bilinçli olarak ayarla (TLS'i ters proxy sağlar).
const hostname = process.env.HOST ?? '127.0.0.1';
const allowedJiraOrigins = (process.env.JIRA_ALLOWED_ORIGINS ?? '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

if (allowedJiraOrigins.length === 0) {
  console.error(
    'HATA: JIRA_ALLOWED_ORIGINS tanımlı değil. Gateway fail-closed çalışır; örn. JIRA_ALLOWED_ORIGINS="https://jira.kurum.internal"',
  );
  process.exit(1);
}

const isDev = process.env.ALLOW_INSECURE_DEV === '1';
// CORS varsayılan KAPALI. Geliştirmede web paneli (4173) için otomatik açılır; üretimde CORS_ORIGIN ile açıkça belirtilir.
const corsOrigin = process.env.CORS_ORIGIN ?? (isDev ? 'http://localhost:4173' : undefined);

const app = createGatewayApp({
  allowedJiraOrigins,
  allowInsecureHttp: isDev,
  ...(corsOrigin ? { corsOrigin } : {}),
  onAudit: (ev) => {
    // Yalnızca metadata (PAT veya ham bug içeriği ASLA yazılmaz)
    console.log(JSON.stringify({ level: 'audit', ...ev }));
  },
});

serve({ fetch: app.fetch, port, hostname }, () => {
  console.log(`QA Co-Pilot Gateway (stateless BFF) http://${hostname}:${port} üzerinde hazır.`);
});
