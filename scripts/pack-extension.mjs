// Derlenmiş eklentiyi (apps/extension/dist) tek bir zip olarak paketler: release/qa-copilot-extension-v<sürüm>.zip
// Zip açılınca TEK bir klasör çıkar; Chrome/Edge'de "Paketlenmemiş öğe yükle" ile o klasör seçilir.
// Node dışında ek araç gerekmez: `zip` varsa onu, yoksa (Windows 10+/macOS) `tar -a` kullanır.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'apps/extension/dist');
const manifestPath = path.join(dist, 'manifest.json');

if (!fs.existsSync(manifestPath)) {
  console.error('apps/extension/dist/manifest.json yok. Önce `pnpm build:ext` çalıştır (ya da `pnpm pack:ext`).');
  process.exit(1);
}

const { version } = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
const folderName = 'qa-copilot-extension';
const outDir = path.join(root, 'release');
const staging = path.join(outDir, folderName);
const zipName = `qa-copilot-extension-v${version}.zip`;
const zipPath = path.join(outDir, zipName);

fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });
fs.cpSync(dist, staging, { recursive: true });

function run(cmd, args) {
  return spawnSync(cmd, args, { cwd: outDir, stdio: 'pipe' });
}

let res = run('zip', ['-r', '-q', zipName, folderName]);
if (res.error || res.status !== 0) res = run('tar', ['-a', '-cf', zipName, folderName]);
if (res.error || res.status !== 0 || !fs.existsSync(zipPath)) {
  console.error('Zip üretilemedi (ne `zip` ne `tar -a` çalıştı). Klasörü elle sıkıştır:', staging);
  process.exit(1);
}

fs.rmSync(staging, { recursive: true, force: true });
const kb = Math.round(fs.statSync(zipPath).size / 1024);
console.log(`Hazır: release/${zipName} (${kb} KB)`);
console.log('Başka bilgisayarda: zip\'i aç → chrome://extensions → Geliştirici modu → "Paketlenmemiş öğe yükle" → açılan klasörü seç.');
