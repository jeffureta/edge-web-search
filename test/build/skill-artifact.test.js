import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const DIST_PAGES = path.resolve('dist/pages');

describe('built skill artifacts', () => {
  it('emits valid SKILL.md with metadata.require-secret and .nojekyll', () => {
    const skillMd = fs.readFileSync(path.join(DIST_PAGES, 'SKILL.md'), 'utf8');
    assert.match(skillMd, /^---\nname: edge-web-search\n/);
    assert.match(skillMd, /metadata:\n\s+require-secret: true/);
    assert.ok(fs.existsSync(path.join(DIST_PAGES, '.nojekyll')));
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
    const out = await sandbox.window.ai_edge_gallery_get_result(JSON.stringify({ query: 'test' }), 'client-only');
    const parsed = JSON.parse(out);
    assert.ok(typeof parsed.result === 'string');
  });
});
