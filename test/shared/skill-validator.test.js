import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  resolveGallerySkillUrls,
  parseAndValidateSkillMd,
  validateLandingPageInstallContract
} from '../../shared/skill-validator.js';

describe('resolveGallerySkillUrls', () => {
  it('normalizes a valid GitHub Pages folder URL and computes SKILL.md and script URLs', () => {
    const res = resolveGallerySkillUrls('https://jeffureta.github.io/edge-web-search');
    assert.equal(res.ok, true);
    assert.deepEqual(res.errors, []);
    assert.equal(res.folderUrl, 'https://jeffureta.github.io/edge-web-search/');
    assert.equal(res.folderName, 'edge-web-search');
    assert.equal(res.skillMdUrl, 'https://jeffureta.github.io/edge-web-search/SKILL.md');
    assert.equal(res.scriptUrl, 'https://jeffureta.github.io/edge-web-search/scripts/index.html');
  });

  it('rejects URLs ending with /SKILL.md (case-insensitive) with actionable diagnostic', () => {
    for (const bad of [
      'https://jeffureta.github.io/edge-web-search/SKILL.md',
      'https://jeffureta.github.io/edge-web-search/skill.md'
    ]) {
      const res = resolveGallerySkillUrls(bad);
      assert.equal(res.ok, false);
      assert.ok(
        res.errors.some((e) => /SKILL\.md/i.test(e) && /Expected at least two '---' sections/i.test(e)),
        `Expected actionable SKILL.md suffix error for ${bad}, got: ${JSON.stringify(res.errors)}`
      );
    }
  });

  it('rejects raw.githubusercontent.com and github.com blob/tree URLs', () => {
    for (const bad of [
      'https://raw.githubusercontent.com/jeffureta/edge-web-search/main/skill',
      'https://github.com/jeffureta/edge-web-search/tree/main/skill',
      'https://github.com/jeffureta/edge-web-search/blob/main/skill/SKILL.md'
    ]) {
      const res = resolveGallerySkillUrls(bad);
      assert.equal(res.ok, false);
      assert.ok(res.errors.length > 0, `Expected error for ${bad}`);
    }
  });

  it('rejects non-HTTPS URLs except localhost/127.0.0.1', () => {
    const httpRemote = resolveGallerySkillUrls('http://example.com/edge-web-search/');
    assert.equal(httpRemote.ok, false);

    const localhost = resolveGallerySkillUrls('http://localhost:8080/edge-web-search/');
    assert.equal(localhost.ok, true);
  });
});

describe('parseAndValidateSkillMd', () => {
  const VALID_SKILL = [
    '---',
    'name: edge-web-search',
    'description: Search the live internet for up-to-date facts.',
    'metadata:',
    '  require-secret: true',
    '  require-secret-description: Enter your Edge Web Search token, worker-url|token, or client-only for zero-proxy mode.',
    '  homepage: https://github.com/jeffureta/edge-web-search',
    '---',
    '',
    '# Edge Web Search',
    '',
    'Call `run_js` with `index.html`.'
  ].join('\n');

  it('parses valid SKILL.md frontmatter and body and enforces expectedFolderName', () => {
    const res = parseAndValidateSkillMd(VALID_SKILL, { expectedFolderName: 'edge-web-search' });
    assert.equal(res.ok, true);
    assert.deepEqual(res.errors, []);
    assert.equal(res.frontmatter.name, 'edge-web-search');
    assert.equal(res.frontmatter.metadata['require-secret'], true);
    assert.match(res.body, /# Edge Web Search/);

    const mismatch = parseAndValidateSkillMd(VALID_SKILL, { expectedFolderName: 'other-skill' });
    assert.equal(mismatch.ok, false);
    assert.ok(mismatch.errors.some((e) => /expectedFolderName|other-skill/i.test(e)));
  });

  it('rejects HTML 404 pages with .nojekyll / folder-URL diagnostic', () => {
    const res = parseAndValidateSkillMd('<!DOCTYPE html><html><body>404 Not Found</body></html>');
    assert.equal(res.ok, false);
    assert.ok(res.errors.some((e) => /HTML/i.test(e)));
  });

  it('rejects missing or single --- delimiter', () => {
    const res = parseAndValidateSkillMd('---\nname: edge-web-search\n# Body without closing fence');
    assert.equal(res.ok, false);
    assert.ok(res.errors.some((e) => /Expected at least two '---' sections/i.test(e)));
  });

  it('rejects UTF-8 BOM, CRLF line endings, and leading text before ---', () => {
    const bom = parseAndValidateSkillMd(`\uFEFF${VALID_SKILL}`);
    assert.equal(bom.ok, false);

    const crlf = parseAndValidateSkillMd(VALID_SKILL.replace(/\n/g, '\r\n'));
    assert.equal(crlf.ok, false);

    const leading = parseAndValidateSkillMd(`\n${VALID_SKILL}`);
    assert.equal(leading.ok, false);
  });

  it('rejects non-kebab-case name, missing description, and unquoted inner quotes in metadata', () => {
    const badName = VALID_SKILL.replace('name: edge-web-search', 'name: Edge_Web_Search');
    assert.equal(parseAndValidateSkillMd(badName).ok, false);

    const noDesc = VALID_SKILL.replace('description: Search the live internet for up-to-date facts.\n', '');
    assert.equal(parseAndValidateSkillMd(noDesc).ok, false);

    const innerQuotes = VALID_SKILL.replace(
      'Enter your Edge Web Search token, worker-url|token, or client-only for zero-proxy mode.',
      'Enter token (or "client-only" for fallback).'
    );
    const innerRes = parseAndValidateSkillMd(innerQuotes);
    assert.equal(innerRes.ok, false);
  });

  it('rejects non-boolean require-secret and empty body', () => {
    const badSecret = VALID_SKILL.replace('require-secret: true', 'require-secret: yes');
    assert.equal(parseAndValidateSkillMd(badSecret).ok, false);

    const emptyBody = VALID_SKILL.split('---').slice(0, 2).join('---') + '---\n   \n';
    assert.equal(parseAndValidateSkillMd(emptyBody).ok, false);
  });

  it('accepts require-secret: false without description, but rejects stale require-secret-description', () => {
    const cleanNoSecret = [
      '---',
      'name: edge-web-search',
      'description: Search the live internet for up-to-date facts.',
      'metadata:',
      '  require-secret: false',
      '  homepage: https://github.com/jeffureta/edge-web-search',
      '---',
      '',
      '# Edge Web Search',
      '',
      'Call `run_js`.'
    ].join('\n');
    assert.equal(parseAndValidateSkillMd(cleanNoSecret).ok, true);

    const staleDesc = VALID_SKILL.replace('require-secret: true', 'require-secret: false');
    const staleRes = parseAndValidateSkillMd(staleDesc);
    assert.equal(staleRes.ok, false);
    assert.ok(staleRes.errors.some((e) => /require-secret-description/i.test(e)));
  });
});

describe('validateLandingPageInstallContract', () => {
  it('passes when landing page advertises folder URL, copy control, self-check, and test bench without /SKILL.md', () => {
    const html = `<!DOCTYPE html><html><body>
      <code data-install-url>https://jeffureta.github.io/edge-web-search/</code>
      <button id="copy-url-btn">Copy Folder URL</button>
      <div id="self-check-results"></div>
      <button id="rerun-check-btn">Re-run Live Check</button>
      <form id="live-test-bench"></form>
      <pre id="test-bench-output"></pre>
    </body></html>`;
    const res = validateLandingPageInstallContract(html, 'https://jeffureta.github.io/edge-web-search/');
    assert.equal(res.ok, true);
    assert.deepEqual(res.errors, []);
  });

  it('fails if install <code> block includes /SKILL.md', () => {
    const html = `<!DOCTYPE html><html><body>
      <code>https://jeffureta.github.io/edge-web-search/SKILL.md</code>
      <button id="copy-url-btn">Copy Folder URL</button>
      <div id="self-check-results"></div>
      <form id="live-test-bench"></form>
      <pre id="test-bench-output"></pre>
    </body></html>`;
    const res = validateLandingPageInstallContract(html, 'https://jeffureta.github.io/edge-web-search/');
    assert.equal(res.ok, false);
  });

  it('fails if live-test-bench or test-bench-output is missing', () => {
    const html = `<!DOCTYPE html><html><body>
      <code data-install-url>https://jeffureta.github.io/edge-web-search/</code>
      <button id="copy-url-btn">Copy Folder URL</button>
      <div id="self-check-results"></div>
    </body></html>`;
    const res = validateLandingPageInstallContract(html, 'https://jeffureta.github.io/edge-web-search/');
    assert.equal(res.ok, false);
    assert.ok(res.errors.some((e) => /live-test-bench/i.test(e)));
  });
});
