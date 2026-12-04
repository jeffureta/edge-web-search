# edge-web-search

A **\$0, zero-API-key** hybrid internet search **Agent Skill** for **Google AI Edge Gallery** (tuned for on-device `Gemma-4-E2B-it` on iOS & Android).

## Architecture
- **Primary (`edge-worker`)**: Self-owned Cloudflare Worker (Free Tier: 100k req/day) fanning out in parallel to zero-key providers (Bing Web/News RSS, Google News RSS, DuckDuckGo HTML/Instant Answer, Wikipedia) + a safe SSRF-guarded URL reader, fused with Reciprocal Rank Fusion (RRF) into a `<= 2,000` char Markdown digest.
- **Automatic Fallback (`client-fallback`)**: Pure-client CORS/JSONP mesh (DuckDuckGo Instant Answer JSONP, Wikipedia, HN Algolia, Wikidata) that runs inside `WKWebView` if the Worker is unreachable or if you enter `client-only` as your secret.
- **Compatibility Validator & Self-Check Portal**: [shared/skill-validator.js](shared/skill-validator.js) enforces Google AI Edge Gallery URL, `SKILL.md` frontmatter, and landing-page contracts at build time and powers the live browser self-check at `https://jeffureta.github.io/edge-web-search/`.

## Install in Google AI Edge Gallery
1. Open **Agent Skills** → tap **Skills** → tap **`+`** → **Load skill from URL**.
2. Paste the **skill folder URL** (do **not** append `/SKILL.md` — the app appends it automatically):
   ```text
   https://jeffureta.github.io/edge-web-search/
   ```
3. Enter your personal `SEARCH_TOKEN`, `https://your-worker.workers.dev|token`, or `client-only` for pure-client mode.

> **Why omit `/SKILL.md`?** Pasting `.../SKILL.md` causes Google AI Edge Gallery (especially on iOS) to request `.../SKILL.md/SKILL.md`, which returns a 404 HTML page and triggers `Error parsing SKILL.md: Invalid format: Expected at least two '---' sections.`

## Development & Verification
```bash
npm run verify
```
