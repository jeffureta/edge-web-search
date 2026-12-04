# edge-web-search

A **\$0, zero-API-key** hybrid internet search **Agent Skill** for **Google AI Edge Gallery** (tuned for on-device `Gemma-4-E2B-it` on iOS & Android).

## Architecture
- **Primary (`edge-worker`)**: Self-owned Cloudflare Worker (Free Tier: 100k req/day) fanning out in parallel to zero-key providers (Bing Web/News RSS, Google News RSS, DuckDuckGo HTML/Instant Answer, Wikipedia) + a safe SSRF-guarded URL reader, fused with Reciprocal Rank Fusion (RRF) into a `<= 2,000` char Markdown digest.
- **Automatic Fallback (`client-fallback`)**: Pure-client CORS/JSONP mesh (GDELT 2.0 News, Open-Meteo Weather, DuckDuckGo Instant Answer JSONP, Wikipedia, HN Algolia, Wikidata, plus direct-fetch for CORS-open URLs) that runs inside `WKWebView` with **zero secret prompt** (`require-secret: false`).
- **Compatibility Validator & Self-Check Portal**: [shared/skill-validator.js](shared/skill-validator.js) enforces Google AI Edge Gallery URL, `SKILL.md` frontmatter, and landing-page contracts at build time and powers the live browser self-check + **Live Search Test Bench** at `https://jeffureta.github.io/edge-web-search/`.

## Install in Google AI Edge Gallery
1. Open **Agent Skills** → tap **Skills** → tap **`+`** → **Load skill from URL**.
2. Paste the **skill folder URL** (do **not** append `/SKILL.md` — the app appends it automatically):
   ```text
   https://jeffureta.github.io/edge-web-search/
   ```
3. **Zero-secret install**: No API key or secret prompt is required—it works immediately in smart client-only mode. (If you deploy your own Cloudflare Worker, set `defaultWorkerUrl` in `skill/config.json` or `require-secret: true` in your fork.)

> **Why omit `/SKILL.md`?** Pasting `.../SKILL.md` causes Google AI Edge Gallery (especially on iOS) to request `.../SKILL.md/SKILL.md`, which returns a 404 HTML page and triggers `Error parsing SKILL.md: Invalid format: Expected at least two '---' sections.`

## Development & Verification
```bash
npm run verify
```
