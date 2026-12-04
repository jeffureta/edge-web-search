import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {
  parseAndValidateSkillMd,
  validateLandingPageInstallContract
} from '../../shared/skill-validator.js';

const DIST_PAGES = path.resolve('dist/pages');
const DIST_LOCAL = path.resolve('dist/local-import/edge-web-search');

describe('built skill artifacts', () => {
  it('emits valid SKILL.md for both GitHub Pages and local-import with .nojekyll', () => {
    for (const dir of [DIST_PAGES, DIST_LOCAL]) {
      const skillMd = fs.readFileSync(path.join(dir, 'SKILL.md'), 'utf8');
      const res = parseAndValidateSkillMd(skillMd, { expectedFolderName: 'edge-web-search' });
      assert.equal(res.ok, true, `SKILL.md invalid in ${dir}: ${res.errors.join('; ')}`);
      assert.equal(res.frontmatter.metadata['require-secret'], false);
    }
    assert.ok(fs.existsSync(path.join(DIST_PAGES, '.nojekyll')));
    assert.ok(fs.existsSync(path.join(DIST_PAGES, '404.html')));
    const page404 = fs.readFileSync(path.join(DIST_PAGES, '404.html'), 'utf8');
    assert.ok(page404.includes('https://jeffureta.github.io/edge-web-search/'));
  });

  it('emits compliant landing page and executes live self-check in VM', async () => {
    const html = fs.readFileSync(path.join(DIST_PAGES, 'index.html'), 'utf8');
    const contract = validateLandingPageInstallContract(html, 'https://jeffureta.github.io/edge-web-search/');
    assert.equal(contract.ok, true, contract.errors.join('; '));

    const scriptMatch = /<script>([\s\S]*?)<\/script>/i.exec(html);
    assert.ok(scriptMatch, 'Expected inline <script> in dist/pages/index.html');

    const skillMd = fs.readFileSync(path.join(DIST_PAGES, 'SKILL.md'), 'utf8');
    const bridgeHtml = fs.readFileSync(path.join(DIST_PAGES, 'scripts/index.html'), 'utf8');
    const elements = new Map([
      ['self-check-results', { innerHTML: '' }],
      ['copy-url-btn', { addEventListener: () => {} }],
      ['rerun-check-btn', { addEventListener: () => {} }],
      ['preflight-btn', { addEventListener: () => {} }],
      ['preflight-url-input', { value: 'https://jeffureta.github.io/edge-web-search/' }],
      ['preflight-result', { textContent: '' }],
      ['live-test-bench', { addEventListener: () => {} }],
      ['test-bench-query', { value: 'test' }],
      ['test-bench-mode', { value: '' }],
      ['test-bench-output', { textContent: '' }]
    ]);

    const sandbox = {
      window: { location: { href: 'https://jeffureta.github.io/edge-web-search/' } },
      document: { getElementById: (id) => elements.get(id) || null },
      navigator: { clipboard: { writeText: async () => {} } },
      fetch: async (url) => {
        if (String(url).endsWith('/SKILL.md')) {
          return { ok: true, status: 200, text: async () => skillMd };
        }
        if (String(url).endsWith('/scripts/index.html')) {
          return { ok: true, status: 200, text: async () => bridgeHtml };
        }
        return { ok: true, status: 200, json: async () => ({ query: { search: [] }, hits: [], search: [], articles: [] }) };
      },
      URL,
      AbortController,
      setTimeout,
      clearTimeout,
      encodeURIComponent,
      JSON,
      Promise,
      Map,
      Set,
      Error
    };
    sandbox.window = Object.assign(sandbox, sandbox.window);
    vm.runInNewContext(scriptMatch[1], sandbox);

    const rows = await sandbox.window.__edgeWebSearchPortal.runLiveSelfCheck();
    assert.equal(rows.length, 3);
    assert.ok(rows.every((r) => r.ok === true), `Expected all live checks to pass: ${JSON.stringify(rows)}`);

    assert.equal(typeof sandbox.window.__edgeWebSearchTestBench?.runBench, 'function');
    const benchOut = await sandbox.window.__edgeWebSearchTestBench.runBench(JSON.stringify({ query: 'test' }), '');
    assert.ok(typeof JSON.parse(benchOut).result === 'string');
  });

  it('README.md advertises folder URL without /SKILL.md suffix', () => {
    const readme = fs.readFileSync(path.resolve('README.md'), 'utf8');
    assert.ok(readme.includes('https://jeffureta.github.io/edge-web-search/'));
    assert.doesNotMatch(readme, /```text\s*https:\/\/jeffureta\.github\.io\/edge-web-search\/SKILL\.md\s*```/);
  });

  it('emits self-contained scripts/index.html with zero external script tags and working global bridge', async () => {
    const html = fs.readFileSync(path.join(DIST_PAGES, 'scripts/index.html'), 'utf8');
    assert.doesNotMatch(html, /<script[^>]+src=/i);

    const scriptMatch = /<script>([\s\S]*?)<\/script>/i.exec(html);
    assert.ok(scriptMatch, 'Expected inline <script> in scripts/index.html');

    const sandbox = {
      window: {},
      fetch: async () => ({ ok: true, status: 200, json: async () => ({ query: { search: [] }, hits: [], search: [] }) }),
      URL,
      AbortController,
      setTimeout,
      clearTimeout,
      encodeURIComponent,
      JSON,
      Promise,
      Map,
      Set,
      Error
    };
    sandbox.window = sandbox;
    vm.runInNewContext(scriptMatch[1], sandbox);

    assert.equal(typeof sandbox.window.ai_edge_gallery_get_result, 'function');
    const out = await sandbox.window.ai_edge_gallery_get_result(JSON.stringify({ query: 'test' }), '');
    const parsed = JSON.parse(out);
    assert.ok(typeof parsed.result === 'string');
  });
});
