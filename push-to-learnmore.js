const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const https = require('https');

const OWNER  = 'LearnMoreAcademy';
const REPO   = 'LearnMoreAcademy';
const BRANCH = 'main';
const ROOT   = __dirname;
const TOKEN  = execSync('gh auth token', { encoding: 'utf8' }).trim();
const BASE   = `https://api.github.com/repos/${OWNER}/${REPO}`;
const HDR    = {
  'Authorization': `token ${TOKEN}`,
  'Accept': 'application/vnd.github.v3+json',
  'Content-Type': 'application/json',
  'User-Agent': 'LearnMore-Push'
};

const SKIP = new Set(['.git','node_modules','.vercel','push-to-learnmore.js',
  'optimize-images.js','gen-qr.js','package.json','package-lock.json',
  'logo-real.png','README-assets.txt']);

function getFiles(dir, base = dir) {
  const out = [];
  for (const e of fs.readdirSync(dir)) {
    if (SKIP.has(e) || e.startsWith('.git')) continue;
    const full = path.join(dir, e);
    const rel  = full.slice(base.length + 1).replace(/\\/g, '/');
    fs.statSync(full).isDirectory() ? out.push(...getFiles(full, base)) : out.push({ full, rel });
  }
  return out;
}

function api(method, ep, body) {
  const data = body ? JSON.stringify(body) : '';
  return new Promise((res, rej) => {
    const req = https.request({
      hostname: 'api.github.com',
      path: `/repos/${OWNER}/${REPO}${ep}`,
      method,
      headers: { ...HDR, 'Content-Length': Buffer.byteLength(data) }
    }, r => {
      let d = '';
      r.on('data', c => d += c);
      r.on('end', () => { try { res({ s: r.statusCode, b: JSON.parse(d) }); } catch { res({ s: r.statusCode, b: d }); }});
    });
    req.on('error', rej);
    if (data) req.write(data);
    req.end();
  });
}

async function sha(p) {
  const r = await api('GET', `/contents/${p}?ref=${BRANCH}`);
  return r.s === 200 ? r.b.sha : null;
}

async function push(rel, full) {
  const b64  = fs.readFileSync(full).toString('base64');
  const s    = await sha(rel);
  const body = { message: `add: ${rel}`, content: b64, branch: BRANCH };
  if (s) body.sha = s;
  const r = await api('PUT', `/contents/${rel}`, body);
  const ok = r.s === 200 || r.s === 201;
  process.stdout.write(`${ok ? '✓' : '✗'} ${rel}${ok ? '' : ' — ' + r.b?.message}\n`);
}

(async () => {
  // Init branch if empty
  const br = await api('GET', `/branches/${BRANCH}`);
  if (br.s !== 200) {
    console.log('Initialising branch...');
    const r = await api('PUT', `/contents/README.md`, {
      message: 'init: LearnMore Academy',
      content: Buffer.from('# LearnMore Academy\nLearn. Build. Get Hired.\n').toString('base64'),
      branch: BRANCH
    });
    if (r.s !== 201) { console.error('Init failed:', r.b.message); process.exit(1); }
    console.log('Branch created ✓\n');
  }

  const files = getFiles(ROOT);
  console.log(`Pushing ${files.length} files to github.com/${OWNER}/${REPO}...\n`);
  for (const { full, rel } of files) await push(rel, full);
  console.log(`\n✅ https://github.com/${OWNER}/${REPO}`);
})();
