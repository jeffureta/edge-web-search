const KEBAB_CASE_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function stripWrappingQuotes(value) {
  if (
    (value.startsWith('"') && value.endsWith('"') && value.length >= 2) ||
    (value.startsWith("'") && value.endsWith("'") && value.length >= 2)
  ) {
    return value.slice(1, -1);
  }
  return value;
}

/**
 * Resolve and validate a Google AI Edge Gallery install URL.
 * Expects a static-hosted skill folder URL (excluding `/SKILL.md`).
 * @param {string} inputUrl
 * @returns {{ ok: boolean, errors: string[], warnings: string[], folderUrl: string, folderName: string, skillMdUrl: string, scriptUrl: string }}
 */
export function resolveGallerySkillUrls(inputUrl) {
  const errors = [];
  const warnings = [];
  const raw = String(inputUrl || '').trim();

  if (!raw) {
    return {
      ok: false,
      errors: ['Skill URL is required.'],
      warnings,
      folderUrl: '',
      folderName: '',
      skillMdUrl: '',
      scriptUrl: ''
    };
  }

  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    return {
      ok: false,
      errors: ['Invalid URL format. Provide a full https:// URL to the skill folder.'],
      warnings,
      folderUrl: '',
      folderName: '',
      skillMdUrl: '',
      scriptUrl: ''
    };
  }

  const isLocalhost = parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
  if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && isLocalhost)) {
    errors.push('URL must use https:// (http:// is only allowed for localhost).');
  }

  if (parsed.hostname === 'raw.githubusercontent.com') {
    errors.push(
      'raw.githubusercontent.com serves files as text/plain and lacks proper MIME types for JS skills. Host on GitHub Pages or Cloudflare Pages instead.'
    );
  }

  if (parsed.hostname === 'github.com' && /\/(blob|tree)\//i.test(parsed.pathname)) {
    errors.push(
      'Standard github.com repository URLs return HTML pages instead of raw SKILL.md and JS assets. Use your GitHub Pages URL instead.'
    );
  }

  if (/\/SKILL\.md$/i.test(parsed.pathname)) {
    errors.push(
      "Do not include '/SKILL.md' in the URL. Google AI Edge Gallery appends '/SKILL.md' automatically; including it causes a 404 HTML response and triggers \"Expected at least two '---' sections\"."
    );
  }

  const cleanPath = parsed.pathname.replace(/\/+$/, '');
  const segments = cleanPath.split('/').filter(Boolean);
  const folderName = segments.length > 0 ? segments[segments.length - 1] : '';
  const folderUrl = `${parsed.origin}${cleanPath}/`;

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    folderUrl,
    folderName,
    skillMdUrl: `${folderUrl}SKILL.md`,
    scriptUrl: `${folderUrl}scripts/index.html`
  };
}

/**
 * Parse and strictly validate a SKILL.md document against Google AI Edge Gallery rules.
 * @param {string} rawText
 * @param {{ expectedFolderName?: string }} [opts]
 * @returns {{ ok: boolean, errors: string[], warnings: string[], frontmatter: object, body: string }}
 */
export function parseAndValidateSkillMd(rawText, { expectedFolderName } = {}) {
  const errors = [];
  const warnings = [];
  const text = String(rawText ?? '');

  if (/^\s*(<!DOCTYPE|<html)/i.test(text)) {
    return {
      ok: false,
      errors: [
        'Received HTML instead of Markdown SKILL.md. Ensure the URL points to the skill folder (without /SKILL.md) and .nojekyll is present on GitHub Pages.'
      ],
      warnings,
      frontmatter: {},
      body: ''
    };
  }

  if (text.startsWith('\uFEFF')) {
    errors.push('SKILL.md must not start with a UTF-8 BOM.');
  }

  if (text.includes('\r\n')) {
    errors.push('SKILL.md must use LF (\\n) line endings, not CRLF (\\r\\n).');
  }

  const normalized = text.replace(/^\uFEFF/, '');
  const lines = normalized.split('\n');

  if (lines[0] !== '---') {
    errors.push("Expected at least two '---' sections: line 1 must be '---'.");
  }

  let closingIdx = -1;
  for (let i = 1; i < lines.length; i++) {
    if (lines[i] === '---') {
      closingIdx = i;
      break;
    }
  }

  if (closingIdx === -1) {
    errors.push("Expected at least two '---' sections: missing closing '---' delimiter.");
    return { ok: false, errors, warnings, frontmatter: {}, body: '' };
  }

  const yamlLines = lines.slice(1, closingIdx);
  const body = lines.slice(closingIdx + 1).join('\n').trim();
  const frontmatter = {};
  let inMetadata = false;

  for (const line of yamlLines) {
    if (!line.trim() || line.trim().startsWith('#')) continue;

    if (/^metadata:\s*$/.test(line)) {
      inMetadata = true;
      frontmatter.metadata = {};
      continue;
    }

    if (inMetadata && /^\s{2,}[a-z0-9_-]+:/i.test(line)) {
      const colonIdx = line.indexOf(':');
      const key = line.slice(0, colonIdx).trim();
      const rawVal = line.slice(colonIdx + 1).trim();

      if (!rawVal.startsWith('"') && !rawVal.startsWith("'") && /["']/.test(rawVal)) {
        errors.push(`metadata.${key} contains unquoted inner quotes which can break naive mobile YAML parsers.`);
      }
      if (!rawVal.startsWith('"') && !rawVal.startsWith("'") && /:\s/.test(rawVal)) {
        errors.push(`metadata.${key} contains ': ' which can break naive mobile YAML parsers.`);
      }

      const val = stripWrappingQuotes(rawVal);
      if (key === 'require-secret') {
        if (val === 'true') frontmatter.metadata[key] = true;
        else if (val === 'false') frontmatter.metadata[key] = false;
        else errors.push('metadata.require-secret must be a boolean (true or false).');
      } else {
        frontmatter.metadata[key] = val;
      }
      continue;
    }

    inMetadata = false;
    const colonIdx = line.indexOf(':');
    if (colonIdx > 0) {
      const key = line.slice(0, colonIdx).trim();
      const rawVal = line.slice(colonIdx + 1).trim();
      frontmatter[key] = stripWrappingQuotes(rawVal);
    }
  }

  if (!frontmatter.name) {
    errors.push('Frontmatter is missing required "name" field.');
  } else {
    if (!KEBAB_CASE_RE.test(frontmatter.name)) {
      errors.push(`Frontmatter "name" (${frontmatter.name}) must be kebab-case.`);
    }
    if (expectedFolderName && frontmatter.name !== expectedFolderName) {
      errors.push(
        `Frontmatter "name" (${frontmatter.name}) must match expectedFolderName (${expectedFolderName}).`
      );
    }
  }

  if (!frontmatter.description) {
    errors.push('Frontmatter is missing required "description" field.');
  }

  if (frontmatter.metadata?.homepage) {
    try {
      const hp = new URL(frontmatter.metadata.homepage);
      if (hp.protocol !== 'https:') {
        errors.push('metadata.homepage must use https://.');
      }
    } catch {
      errors.push('metadata.homepage must be a valid URL.');
    }
  }

  if (
    frontmatter.metadata?.['require-secret'] === false &&
    frontmatter.metadata?.['require-secret-description']
  ) {
    errors.push('metadata.require-secret-description should be omitted when metadata.require-secret is false.');
  }

  if (!body) {
    errors.push('SKILL.md must have a non-empty Markdown instructions body after the closing "---".');
  }

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    frontmatter,
    body
  };
}

/**
 * Validate that the generated landing page enforces the folder-URL install contract.
 * @param {string} html
 * @param {string} expectedFolderUrl
 * @returns {{ ok: boolean, errors: string[] }}
 */
export function validateLandingPageInstallContract(html, expectedFolderUrl) {
  const errors = [];
  const doc = String(html || '');

  if (!doc.includes(expectedFolderUrl)) {
    errors.push(`Landing page must display the canonical folder URL: ${expectedFolderUrl}`);
  }

  const codeMatches = doc.match(/<code\b[^>]*>([\s\S]*?)<\/code>/gi) || [];
  for (const tag of codeMatches) {
    if (/https?:\/\/[^\s<]+\/SKILL\.md/i.test(tag)) {
      errors.push('Landing page must not place a .../SKILL.md URL inside an install <code> block.');
    }
  }

  if (!doc.includes('copy-url-btn')) {
    errors.push('Landing page must include the Copy Folder URL button (#copy-url-btn).');
  }

  if (!doc.includes('self-check-results')) {
    errors.push('Landing page must include the Live Compatibility Self-Check container (#self-check-results).');
  }

  if (!doc.includes('live-test-bench')) {
    errors.push('Landing page must include the Live Search Test Bench form (#live-test-bench).');
  }

  if (!doc.includes('test-bench-output')) {
    errors.push('Landing page must include the Live Search Test Bench output (#test-bench-output).');
  }

  return { ok: errors.length === 0, errors };
}
