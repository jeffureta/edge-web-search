import fs from 'node:fs';
import path from 'node:path';
import {
  resolveGallerySkillUrls,
  parseAndValidateSkillMd,
  validateLandingPageInstallContract
} from '../shared/skill-validator.js';

const ROOT = process.cwd();
const CONFIG_PATH = path.join(ROOT, 'skill/config.json');
const DIST_PAGES = path.join(ROOT, 'dist/pages');
const DIST_LOCAL = path.join(ROOT, 'dist/local-import/edge-web-search');

function stripImportsExports(code) {
  return code
    .replace(/^import\s+[\s\S]*?from\s+['"][^'"]+['"];\s*$/gm, '')
    .replace(/^export\s+(async\s+)?function\s+/gm, '$1function ')
    .replace(/^export\s+const\s+/gm, 'const ')
    .replace(/^export\s+\{[\s\S]*?\};\s*$/gm, '');
}

function buildSelfContainedHtml(defaultWorkerUrl) {
  const files = [
    'shared/contract.js',
    'shared/ranker.js',
    'shared/formatter.js',
    'skill/fallback-providers.js',
    'skill/runtime.js'
  ];

  const bundledJs = files
    .map((rel) => {
      const raw = fs.readFileSync(path.join(ROOT, rel), 'utf8');
      return `// --- ${rel} ---\n${stripImportsExports(raw)}`;
    })
    .join('\n\n');

  const safeUrl = JSON.stringify(defaultWorkerUrl || '');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>Edge Web Search Skill</title>
</head>
<body>
<script>
(function() {
  'use strict';
${bundledJs}

  window['ai_edge_gallery_get_result'] = createSkillHandler({
    defaultWorkerUrl: ${safeUrl}
  });
})();
</script>
</body>
</html>
`;
}

function buildLandingPage(publicSkillUrl) {
  const validatorSrc = stripImportsExports(
    fs.readFileSync(path.join(ROOT, 'shared/skill-validator.js'), 'utf8')
  );
  const safePublicUrl = JSON.stringify(publicSkillUrl);

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Edge Web Search — Google AI Edge Gallery Skill</title>
  <style>
    :root { --bg: #ffffff; --fg: #111827; --muted: #4b5563; --card: #f9fafb; --border: #e5e7eb; --accent: #1d4ed8; --ok: #047857; --warn: #b45309; --err: #b91c1c; }
    * { box-sizing: border-box; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; max-width: 720px; margin: 2rem auto; padding: 0 1rem 3rem; line-height: 1.55; color: var(--fg); background: var(--bg); }
    h1 { margin-bottom: 0.25rem; }
    h2 { margin-top: 1.75rem; font-size: 1.15rem; }
    .card { background: var(--card); border: 1px solid var(--border); border-radius: 12px; padding: 1rem; margin: 1rem 0; }
    .url-row { display: flex; flex-wrap: wrap; gap: 0.5rem; align-items: center; margin: 0.5rem 0; }
    code { background: #eef2ff; color: #1e3a8a; padding: 0.35rem 0.6rem; border-radius: 6px; font-size: 0.9rem; word-break: break-all; }
    button { background: var(--accent); color: #fff; border: 0; border-radius: 8px; padding: 0.5rem 0.9rem; font-size: 0.9rem; font-weight: 600; cursor: pointer; }
    button.secondary { background: #374151; }
    input[type="url"] { width: 100%; padding: 0.55rem 0.7rem; border: 1px solid var(--border); border-radius: 8px; font-size: 0.95rem; margin: 0.4rem 0; }
    .note { color: var(--warn); font-weight: 600; font-size: 0.92rem; margin: 0.4rem 0 0; }
    .check-item { display: flex; justify-content: space-between; gap: 0.75rem; padding: 0.45rem 0; border-bottom: 1px solid var(--border); font-size: 0.92rem; }
    .check-item:last-child { border-bottom: 0; }
    .badge { font-weight: 700; white-space: nowrap; }
    .badge.pass { color: var(--ok); }
    .badge.fail { color: var(--err); }
    .muted { color: var(--muted); font-size: 0.9rem; }
  </style>
</head>
<body>
  <h1>Edge Web Search</h1>
  <p class="muted">A <strong>$0, zero-API-key</strong> hybrid web, news, and URL-reader Agent Skill for <strong>Google AI Edge Gallery</strong> (iOS &amp; Android).</p>

  <div class="card">
    <h2 style="margin-top:0">1. Copy Skill Folder URL</h2>
    <div class="url-row">
      <code data-install-url>${publicSkillUrl}</code>
      <button id="copy-url-btn" type="button">Copy Folder URL</button>
    </div>
    <p class="note">Paste the folder URL only — do NOT append <code>SKILL.md</code> (iOS appends it automatically).</p>
    <p id="copy-status" class="muted" aria-live="polite"></p>
  </div>

  <div class="card">
    <h2 style="margin-top:0">2. Install in Google AI Edge Gallery</h2>
    <ol>
      <li>Update Google AI Edge Gallery (iOS v1.0.3+ recommended).</li>
      <li>Open <strong>Agent Skills</strong> → tap <strong>Skills</strong> → tap <strong>+</strong> → <strong>Load skill from URL</strong>.</li>
      <li>Paste <code>${publicSkillUrl}</code> and tap <strong>Add</strong>.</li>
      <li>When prompted for a secret, enter <code>client-only</code> (or <code>https://your-worker.workers.dev|token</code>).</li>
    </ol>
  </div>

  <div class="card">
    <div style="display:flex;justify-content:space-between;align-items:center;gap:0.5rem;flex-wrap:wrap">
      <h2 style="margin:0">3. Live Compatibility Self-Check</h2>
      <button id="rerun-check-btn" class="secondary" type="button">Re-run Live Check</button>
    </div>
    <div id="self-check-results" style="margin-top:0.75rem">Running checks...</div>
  </div>

  <div class="card">
    <h2 style="margin-top:0">4. Custom URL Preflight Checker</h2>
    <p class="muted">Test any candidate skill URL before pasting it into Google AI Edge Gallery:</p>
    <input id="preflight-url-input" type="url" value="${publicSkillUrl}" placeholder="https://username.github.io/skill-name/">
    <button id="preflight-btn" class="secondary" type="button">Check URL</button>
    <div id="preflight-result" class="muted" style="margin-top:0.5rem"></div>
  </div>

  <p><a href="https://github.com/jeffureta/edge-web-search">View Source on GitHub</a></p>

  <script>
  (function() {
    'use strict';
    const CANONICAL_URL = ${safePublicUrl};
    ${validatorSrc}

    function renderRows(container, rows) {
      if (!container) return;
      container.innerHTML = rows.map(function(r) {
        const cls = r.ok ? 'pass' : 'fail';
        const label = r.ok ? 'PASS' : 'FAIL';
        return '<div class="check-item"><span>' + r.name + (r.detail ? ' — <span class="muted">' + r.detail + '</span>' : '') + '</span><span class="badge ' + cls + '">' + label + '</span></div>';
      }).join('');
    }

    async function runLiveSelfCheck() {
      const container = document.getElementById('self-check-results');
      const baseHref = (typeof window !== 'undefined' && window.location && /^https?:/i.test(window.location.href))
        ? window.location.href.split('#')[0].split('?')[0].replace(/index\\.html$/i, '')
        : CANONICAL_URL;
      const urlCheck = resolveGallerySkillUrls(baseHref);
      const rows = [
        { name: 'Folder URL Contract', ok: urlCheck.ok, detail: urlCheck.ok ? urlCheck.folderUrl : urlCheck.errors.join(' ') }
      ];

      if (typeof fetch === 'function' && urlCheck.ok) {
        try {
          const mdRes = await fetch(urlCheck.skillMdUrl, { cache: 'no-store' });
          const mdText = await mdRes.text();
          const parsed = parseAndValidateSkillMd(mdText, { expectedFolderName: urlCheck.folderName });
          rows.push({
            name: 'SKILL.md Fetch & Frontmatter',
            ok: mdRes.ok && parsed.ok,
            detail: parsed.ok ? 'HTTP ' + mdRes.status + ' (' + parsed.frontmatter.name + ')' : parsed.errors.join(' ')
          });
        } catch (err) {
          rows.push({ name: 'SKILL.md Fetch & Frontmatter', ok: false, detail: err && err.message ? err.message : 'Fetch error' });
        }

        try {
          const jsRes = await fetch(urlCheck.scriptUrl, { cache: 'no-store' });
          const jsHtml = await jsRes.text();
          const hasBridge = jsHtml.includes('ai_edge_gallery_get_result');
          const hasExtScript = /<script[^>]+src=/i.test(jsHtml);
          const ok = jsRes.ok && hasBridge && !hasExtScript;
          rows.push({
            name: 'scripts/index.html Bridge',
            ok: ok,
            detail: ok ? 'HTTP ' + jsRes.status + ' (self-contained)' : 'Missing bridge or invalid script bundle'
          });
        } catch (err) {
          rows.push({ name: 'scripts/index.html Bridge', ok: false, detail: err && err.message ? err.message : 'Fetch error' });
        }
      }

      renderRows(container, rows);
      return rows;
    }

    function wireUi() {
      const copyBtn = document.getElementById('copy-url-btn');
      const copyStatus = document.getElementById('copy-status');
      if (copyBtn) {
        copyBtn.addEventListener('click', async function() {
          try {
            if (navigator && navigator.clipboard && navigator.clipboard.writeText) {
              await navigator.clipboard.writeText(CANONICAL_URL);
            }
            if (copyStatus) copyStatus.textContent = 'Copied folder URL to clipboard.';
          } catch {
            if (copyStatus) copyStatus.textContent = 'Copy manually: ' + CANONICAL_URL;
          }
        });
      }

      const rerunBtn = document.getElementById('rerun-check-btn');
      if (rerunBtn) {
        rerunBtn.addEventListener('click', function() { runLiveSelfCheck(); });
      }

      const preBtn = document.getElementById('preflight-btn');
      const preInput = document.getElementById('preflight-url-input');
      const preOut = document.getElementById('preflight-result');
      if (preBtn && preInput && preOut) {
        preBtn.addEventListener('click', function() {
          const res = resolveGallerySkillUrls(preInput.value);
          preOut.textContent = res.ok
            ? 'Valid folder URL: ' + res.folderUrl + ' (will fetch ' + res.skillMdUrl + ')'
            : 'Invalid: ' + res.errors.join(' ');
        });
      }
    }

    window.__edgeWebSearchPortal = { runLiveSelfCheck: runLiveSelfCheck };
    if (typeof document !== 'undefined') {
      wireUi();
      runLiveSelfCheck();
    }
  })();
  </script>
</body>
</html>
`;
}

function main() {
  const cfg = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
  const resolved = resolveGallerySkillUrls(cfg.publicSkillUrl);
  if (!resolved.ok) {
    console.error('Invalid publicSkillUrl in skill/config.json:', resolved.errors.join('; '));
    process.exit(1);
  }

  const skillMd = fs.readFileSync(path.join(ROOT, 'skill/SKILL.md'), 'utf8');
  const mdCheck = parseAndValidateSkillMd(skillMd, { expectedFolderName: resolved.folderName });
  if (!mdCheck.ok) {
    console.error('SKILL.md validation failed:', mdCheck.errors.join('; '));
    process.exit(1);
  }

  const landingHtml = buildLandingPage(resolved.folderUrl);
  const landingCheck = validateLandingPageInstallContract(landingHtml, resolved.folderUrl);
  if (!landingCheck.ok) {
    console.error('Landing page contract validation failed:', landingCheck.errors.join('; '));
    process.exit(1);
  }

  const html = buildSelfContainedHtml(cfg.defaultWorkerUrl);

  for (const dir of [
    path.join(DIST_PAGES, 'scripts'),
    path.join(DIST_LOCAL, 'scripts')
  ]) {
    fs.mkdirSync(dir, { recursive: true });
  }

  fs.writeFileSync(path.join(DIST_PAGES, 'SKILL.md'), skillMd, 'utf8');
  fs.writeFileSync(path.join(DIST_PAGES, 'scripts/index.html'), html, 'utf8');
  fs.writeFileSync(path.join(DIST_PAGES, 'index.html'), landingHtml, 'utf8');
  fs.writeFileSync(path.join(DIST_PAGES, '.nojekyll'), '', 'utf8');

  fs.writeFileSync(path.join(DIST_LOCAL, 'SKILL.md'), skillMd, 'utf8');
  fs.writeFileSync(path.join(DIST_LOCAL, 'scripts/index.html'), html, 'utf8');

  console.log('Built dist/pages and dist/local-import/edge-web-search successfully.');
}

main();
