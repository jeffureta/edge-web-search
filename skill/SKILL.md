---
name: edge-web-search
description: Search the live internet for up-to-date facts, breaking news, prices, weather, or read a specific webpage URL.
metadata:
  require-secret: true
  require-secret-description: Enter your personal Edge Web Search token (or "client-only" to run the built-in zero-proxy fallback).
  homepage: https://github.com/jeffureta/edge-web-search
---

# Edge Web Search

Use this skill whenever the user asks for current events, live facts, recent releases, weather, prices, or asks you to read/summarize a specific `http://` or `https://` URL.

## How to Call `run_js`

Call the `run_js` tool with:
- `script_name`: `index.html`
- `data`: A JSON string with `query` (required) and optional `mode` (`"web"`, `"news"`, or `"url"`).

### Examples
1. General web search:
   `{"query": "current Node.js LTS version", "mode": "web"}`
2. Breaking news / recent events:
   `{"query": "latest AI news today", "mode": "news"}`
3. Read a specific webpage URL:
   `{"query": "https://example.com/article", "mode": "url"}`

## Response Rules
- Answer concisely in **2–5 sentences** using only facts returned by the tool.
- Cite sources inline using `[1]`, `[2]`, etc. matching the numbered results.
- Match the user's language.
- If the tool returns no relevant results or an error, state that clearly instead of guessing.
