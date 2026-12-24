// scripts/sync-config.mjs
// Menurunkan CSP (vercel.json, serve.json) dan preconnect (index.html) dari config.js.
//   npm run config             -> tulis ulang ketiga file
//   node scripts/sync-config.mjs --check  -> exit 1 kalau ada yang belum sinkron
// CSP diubah DI SINI (bukan langsung di vercel.json/serve.json, nanti tertimpa).
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

export function readConfig(root = ROOT) {
  const sandbox = { window: {} };
  vm.runInNewContext(fs.readFileSync(path.join(root, 'config.js'), 'utf8'), sandbox);
  const cfg = sandbox.window.PNM_CONFIG;
  if (!cfg?.SUPABASE_URL || !cfg?.SUPABASE_ANON_KEY) throw new Error('config.js: SUPABASE_URL / SUPABASE_ANON_KEY kosong.');
  // Modul menempelkan '/rest/v1/...' langsung ke nilai ini, dan CSP hanya mengizinkan origin.
  if (new URL(cfg.SUPABASE_URL).origin !== cfg.SUPABASE_URL) {
    throw new Error(`config.js: SUPABASE_URL harus origin saja, tanpa path atau "/" di ujung (${cfg.SUPABASE_URL}).`);
  }
  return cfg;
}

// dev = serve.json (lokal, tanpa build): supabase-js masih dari CDN dan boleh lewat http.
export function buildCsp(supabaseUrl, { dev = false } = {}) {
  const ws = supabaseUrl.replace(/^http/, 'ws'); // https -> wss, http -> ws
  const jsd = 'https://cdn.jsdelivr.net';
  const cdnjs = 'https://cdnjs.cloudflare.com';
  const turnstile = 'https://challenges.cloudflare.com';
  const directives = {
    'default-src': ["'self'"],
    'base-uri': ["'none'"],
    'object-src': ['blob:'],
    'frame-src': ['blob:', turnstile],
    'frame-ancestors': ["'none'"],
    'form-action': ["'self'"],
    'script-src': [
      "'self'", "'wasm-unsafe-eval'",
      ...(dev ? [`${jsd}/npm/@supabase/supabase-js@2`, `${jsd}/npm/@supabase/supabase-js@2/`] : []),
      ...[
        'xlsx@0.18.5', 'xlsx-js-style@1.2.0', 'jszip@3.10.1', 'jspdf@2.5.1', 'exceljs@4.3.0', 'exceljs@4.4.0',
        'docx@8.6.0', 'pdfjs-dist@3.11.174', 'tesseract.js@5.1.0', 'tesseract.js@v5.1.0', 'tesseract.js-core@v5.1.0',
      ].map((p) => `${jsd}/npm/${p}/`),
      ...['pdf-lib/1.17.1', 'pdf.js/3.11.174', 'jszip/3.10.1'].map((p) => `${cdnjs}/ajax/libs/${p}/`),
      turnstile,
    ],
    'style-src': ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com', jsd],
    'font-src': ["'self'", 'https://fonts.gstatic.com', jsd],
    'img-src': ["'self'", 'data:', 'blob:', supabaseUrl],
    'connect-src': ["'self'", supabaseUrl, ws, jsd, cdnjs, turnstile],
    'worker-src': ["'self'", 'blob:', jsd, cdnjs],
    'manifest-src': ["'self'"],
  };
  const out = Object.entries(directives).map(([k, v]) => `${k} ${v.join(' ')}`);
  if (!dev) out.push('upgrade-insecure-requests');
  return out.join('; ');
}

// Mengembalikan daftar file yang (tadinya) tidak sinkron. check=true: tidak menulis apa pun.
export function syncConfig({ check = false, root = ROOT } = {}) {
  const { SUPABASE_URL } = readConfig(root);
  const cspRe = /("key":\s*"Content-Security-Policy",\s*"value":\s*)"[^"]*"/;
  const targets = [
    ['vercel.json', cspRe, (m, head) => head + JSON.stringify(buildCsp(SUPABASE_URL))],
    ['serve.json', cspRe, (m, head) => head + JSON.stringify(buildCsp(SUPABASE_URL, { dev: true }))],
    ['index.html', /(<link id="pnm-supabase-preconnect" rel="preconnect" href=)"[^"]*"/, (m, head) => `${head}"${SUPABASE_URL}"`],
  ];
  const stale = [];
  for (const [name, re, replacer] of targets) {
    const file = path.join(root, name);
    const before = fs.readFileSync(file, 'utf8');
    if (!re.test(before)) throw new Error(`${name}: bagian yang harus disinkronkan tidak ditemukan.`);
    const after = before.replace(re, replacer);
    if (after === before) continue;
    stale.push(name);
    if (!check) fs.writeFileSync(file, after);
  }
  return stale;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const check = process.argv.includes('--check');
  const stale = syncConfig({ check });
  if (!stale.length) console.log('config: sudah sinkron.');
  else console.log(`config: ${check ? 'BELUM sinkron' : 'diperbarui'} -> ${stale.join(', ')}`);
  if (check && stale.length) process.exit(1);
}
