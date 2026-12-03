#!/usr/bin/env node
/**
 * Açık Kaynak Lisans Beyaz Listesi Denetleyicisi (CI License Gate)
 *
 * Neden var?
 * Bu proje kâr amacı gütmeyen, öğretici ve %100 izin verici açık kaynak (permissive OSS)
 * bileşenlerle geliştirilir. Bu betik, node_modules/.pnpm içindeki tüm doğrudan ve alt
 * bağımlılıkların (transitive dependencies) package.json lisans alanlarını çevrimdışı ve
 * deterministik olarak tarar; GPL, AGPL, SSPL, BSL, ELv2 veya ticari lisanslı bir paketin
 * projeye sızmasını otomatik olarak engeller.
 */

import fs from 'node:fs';
import path from 'node:path';

const ALLOWED_RUNTIME_LICENSES = new Set([
  'MIT',
  'Apache-2.0',
  'BSD-2-Clause',
  'BSD-3-Clause',
  'ISC',
  '0BSD',
  'Unlicense',
  'CC0-1.0',
  'OFL-1.1',
]);

// Yalnızca geliştirme/test/build aracında, YALNIZCA aşağıdaki paketler için izin verilen lisanslar
// (dağıtılan runtime bundle'a girmezler). Başka bir paket bu lisanslarla gelirse kapı başarısız olur.
// - MPL-2.0: axe-core ve @axe-core/playwright (erişilebilirlik test aracı)
// - CC-BY-4.0: caniuse-lite (Vite/browserslist build-time veri tablosu, atıf lisansı)
// Bu liste AGENTS.md "1. Açık Kaynak ve Lisans Kuralları" bölümündeki istisna notuyla aynı tutulmalıdır.
const DEV_ONLY_EXCEPTIONS = new Map([
  ['MPL-2.0', new Set(['axe-core', '@axe-core/playwright'])],
  ['CC-BY-4.0', new Set(['caniuse-lite'])],
]);

function parseLicenseTokens(expression) {
  if (!expression || typeof expression !== 'string') return [];
  return expression
    .replace(/[()]/g, ' ')
    .split(/\s+(?:OR|AND)\s+/i)
    .map((t) => t.trim())
    .filter(Boolean);
}

function normalizeLicense(pkg) {
  if (typeof pkg.license === 'string') return pkg.license.trim();
  if (pkg.license && typeof pkg.license === 'object' && typeof pkg.license.type === 'string') {
    return pkg.license.type.trim();
  }
  if (Array.isArray(pkg.licenses) && pkg.licenses.length > 0) {
    return pkg.licenses.map((l) => (typeof l === 'string' ? l : l.type)).filter(Boolean).join(' OR ');
  }
  return '';
}

function isLicenseAllowed(expression, pkgName) {
  if (!expression) return false;
  const isOr = /\s+OR\s+/i.test(expression);
  const tokens = parseLicenseTokens(expression);
  if (tokens.length === 0) return false;

  const checkToken = (tok) =>
    ALLOWED_RUNTIME_LICENSES.has(tok) || DEV_ONLY_EXCEPTIONS.get(tok)?.has(pkgName) === true;

  return isOr ? tokens.some(checkToken) : tokens.every(checkToken);
}

function collectInstalledPackages(rootDir) {
  const pnpmDir = path.join(rootDir, 'node_modules', '.pnpm');
  if (!fs.existsSync(pnpmDir)) return [];

  const found = new Map();
  for (const entry of fs.readdirSync(pnpmDir, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name === 'node_modules') continue;
    const nmDir = path.join(pnpmDir, entry.name, 'node_modules');
    if (!fs.existsSync(nmDir)) continue;

    for (const pkgEntry of fs.readdirSync(nmDir, { withFileTypes: true })) {
      if (pkgEntry.name.startsWith('.')) continue;
      if (pkgEntry.name.startsWith('@')) {
        const scopeDir = path.join(nmDir, pkgEntry.name);
        if (!fs.existsSync(scopeDir) || !fs.statSync(scopeDir).isDirectory()) continue;
        for (const scoped of fs.readdirSync(scopeDir, { withFileTypes: true })) {
          const pkgJsonPath = path.join(scopeDir, scoped.name, 'package.json');
          if (fs.existsSync(pkgJsonPath)) {
            const pkg = JSON.parse(fs.readFileSync(pkgJsonPath, 'utf8'));
            const key = `${pkg.name}@${pkg.version}`;
            if (!found.has(key)) found.set(key, { name: pkg.name, version: pkg.version, license: normalizeLicense(pkg) });
          }
        }
      } else {
        const pkgJsonPath = path.join(nmDir, pkgEntry.name, 'package.json');
        if (fs.existsSync(pkgJsonPath)) {
          const pkg = JSON.parse(fs.readFileSync(pkgJsonPath, 'utf8'));
          const key = `${pkg.name}@${pkg.version}`;
          if (!found.has(key)) found.set(key, { name: pkg.name, version: pkg.version, license: normalizeLicense(pkg) });
        }
      }
    }
  }
  return [...found.values()];
}

const rootDir = process.cwd();
const packages = collectInstalledPackages(rootDir);

if (packages.length === 0) {
  console.log('ℹ️  Henüz kurulmuş npm bağımlılığı yok. Lisans kapısı hazır.');
  process.exit(0);
}

const byLicense = new Map();
const violations = [];

for (const pkg of packages) {
  const lic = pkg.license || 'UNKNOWN';
  byLicense.set(lic, (byLicense.get(lic) || 0) + 1);
  if (!isLicenseAllowed(pkg.license, pkg.name)) {
    violations.push(pkg);
  }
}

if (violations.length > 0) {
  console.error('❌ LİSANS KAPISI BAŞARISIZ — Beyaz liste dışı paket tespit edildi:\n');
  for (const v of violations) {
    console.error(`  • ${v.name}@${v.version} — Lisans: "${v.license || 'BELİRTİLMEMİŞ'}"`);
  }
  console.error('\nİzinli lisanslar:', [...ALLOWED_RUNTIME_LICENSES].join(', '));
  process.exit(1);
}

const summary = [...byLicense.entries()]
  .sort((a, b) => b[1] - a[1])
  .map(([lic, count]) => `${lic}: ${count}`)
  .join(', ');

console.log(`✅ Lisans kapısı geçti! Kontrol edilen paket: ${packages.length} (${summary}). Sıfır ihlal.`);
