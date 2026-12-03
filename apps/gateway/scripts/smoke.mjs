// Derlenmiş gateway'i gerçekten başlatıp /health'e istek atar (CI ve Docker öncesi duman testi).
import { spawn } from 'node:child_process';

const port = 18787;
const child = spawn('node', ['dist/server.mjs'], {
  env: {
    ...process.env,
    HOST: '127.0.0.1',
    PORT: String(port),
    JIRA_ALLOWED_ORIGINS: 'https://jira.example.test',
  },
  stdio: ['ignore', 'inherit', 'inherit'],
});

let exited = false;
child.on('exit', () => {
  exited = true;
});

async function main() {
  for (let i = 0; i < 40 && !exited; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/health`);
      const body = await res.json();
      if (res.ok && body.ok === true) {
        console.log('smoke: /health OK');
        return true;
      }
    } catch {
      /* henüz hazır değil */
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  return false;
}

const ok = await main();
child.kill();
process.exit(ok ? 0 : 1);
