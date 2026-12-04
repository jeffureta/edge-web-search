import fs from 'node:fs';
import path from 'node:path';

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

function buildLandingPage() {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Edge Web Search — Google AI Edge Gallery Skill</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, sans-serif; max-width: 680px; margin: 3rem auto; padding: 0 1.25rem; line-height: 1.6; color: #111; }
    code { background: #f4f4f5; padding: 0.2rem 0.4rem; border-radius: 4px; font-size: 0.9em; }
    pre { background: #f4f4f5; padding: 1rem; border-radius: 8px; overflow-x: auto; }
  </style>
</head>
<body>
  <h1>Edge Web Search</h1>
  <p>A <strong>$0, zero-API-key</strong> hybrid web, news, and URL-reader Agent Skill for <strong>Google AI Edge Gallery</strong>.</p>
  <h2>Install in Google AI Edge Gallery</h2>
  <ol>
    <li>Open <strong>Agent Skills</strong> → tap <strong>Skills</strong> → tap <strong>+</strong> → <strong>Load skill from URL</strong>.</li>
    <li>Paste: <code>https://jeffureta.github.io/edge-web-search/SKILL.md</code></li>
    <li>Enter your personal <code>SEARCH_TOKEN</code> (or <code>client-only</code> for the built-in zero-proxy fallback).</li>
  </ol>
  <p><a href="https://github.com/jeffureta/edge-web-search">View Source on GitHub</a></p>
</body>
</html>
`;
}

function main() {
  const cfg = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
  const html = buildSelfContainedHtml(cfg.defaultWorkerUrl);
  const skillMd = fs.readFileSync(path.join(ROOT, 'skill/SKILL.md'), 'utf8');

  for (const dir of [
    path.join(DIST_PAGES, 'scripts'),
    path.join(DIST_LOCAL, 'scripts')
  ]) {
    fs.mkdirSync(dir, { recursive: true });
  }

  fs.writeFileSync(path.join(DIST_PAGES, 'SKILL.md'), skillMd, 'utf8');
  fs.writeFileSync(path.join(DIST_PAGES, 'scripts/index.html'), html, 'utf8');
  fs.writeFileSync(path.join(DIST_PAGES, 'index.html'), buildLandingPage(), 'utf8');
  fs.writeFileSync(path.join(DIST_PAGES, '.nojekyll'), '', 'utf8');

  fs.writeFileSync(path.join(DIST_LOCAL, 'SKILL.md'), skillMd, 'utf8');
  fs.writeFileSync(path.join(DIST_LOCAL, 'scripts/index.html'), html, 'utf8');

  console.log('Built dist/pages and dist/local-import/edge-web-search successfully.');
}

main();
