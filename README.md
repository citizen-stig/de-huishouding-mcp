# de-huishouding-mcp

MCP server for the de HuisHouding VvE owner portal (`dehuishouding.twinq.nl`, a Twinq
portal built on Oracle APEX). The portal has no public API, so the server drives it with
a headless browser via Playwright, logs in with your owner account and turns pages into
markdown for an LLM.

It is read-only: it never submits forms other than the login form. The only thing it
writes is a document on your own disk when you ask to save one.

## Install in Claude Desktop (no technical knowledge needed)

Download `de-huishouding.mcpb`, double-click it, click Install and fill in your portal
username and password. A step-by-step guide in Dutch is in [HANDLEIDING.md](HANDLEIDING.md);
what happens with your data is described in [PRIVACY.md](PRIVACY.md).

To build the bundle yourself:

```sh
npm install
npm run pack        # writes build/de-huishouding.mcpb
```

The bundle contains the compiled server and its production dependencies and runs on
macOS, Windows and Linux with the Node runtime built into Claude Desktop. It uses the
Chrome or Edge already on the computer; if there is none, it downloads Chromium once.

## Tools

| Tool | What it does |
| --- | --- |
| `list_pages` | All pages in the portal menu with ids and menu group |
| `get_page` | Read a page by id, menu name or URL: fields, full tables, document cards, links, embedded PDF text. Optional `select` sets dropdown filters such as the fiscal year |
| `get_document` | Fetch a document by id or URL and return its text (PDF) |
| `save_document` | Save a document to the download folder (never overwrites) |
| `screenshot` | Full-page PNG of a page |
| `get_my_balance` | Shortcut for "Mijn saldo" |
| `list_meetings` | Shortcut for "Vergaderingen"; rows link to detail pages with agenda, minutes and decisions |
| `list_documents` | Shortcut for "Belangrijke documenten" |
| `list_announcements` | Shortcut for "Mededelingen" |
| `list_repair_requests` | Shortcut for "Reparatieverzoeken en opdrachten" |
| `get_balance_sheet` | Shortcut for "Balans en resultaten" (PDF text) |
| `get_budget_vs_actual` | Shortcut for "Werkelijk t.o.v. begroting" (PDF text) |

Shortcuts accept `fiscal_year` (e.g. `"2025"`).

## Manual setup (developers, other MCP clients)

```sh
npm install
cp .env.example .env   # fill in your portal credentials
npm run build
```

The `.env` file is read from the project root regardless of the working directory the
client starts the server from. Environment variables override it.

| Variable | Meaning |
| --- | --- |
| `TWINQ_USERNAME`, `TWINQ_PASSWORD` | Portal login (required) |
| `TWINQ_BASE_URL` | Portal address, default `https://dehuishouding.twinq.nl` |
| `TWINQ_DOWNLOAD_DIR` | Folder for `save_document`, default `~/Downloads/de HuisHouding` |
| `TWINQ_HEADLESS` | `false` shows the browser window |
| `TWINQ_BROWSER_PATH` | Use a specific Chrome/Chromium executable |

Claude Code:

```sh
claude mcp add de-huishouding -- node /path/to/de-huishouding-mcp/dist/index.js
```

Other clients:

```json
{
  "mcpServers": {
    "de-huishouding": {
      "command": "node",
      "args": ["/path/to/de-huishouding-mcp/dist/index.js"]
    }
  }
}
```

## Failure handling

Tools never crash the server; they return a plain-language message the assistant can
pass on:

- Missing username or password: the server still starts and explains where to enter them.
- Rejected login: reported once with the portal's own message. No further login attempts
  are made until the server restarts with new settings, so the account cannot get locked.
- Portal unreachable, slow or changed: a short explanation plus one line of technical detail.
- No browser on the computer: a one-time Chromium download starts in the background.

The browser closes after 10 minutes without a tool call and starts again on the next one.

## Development

```sh
npm run smoke -- pages                                   # list menu
npm run smoke -- page "Mijn saldo" '{"Kies boekjaar":"2024"}'
npm run smoke -- doc 107874800                           # download by id
npm test                                                 # drive the server over stdio (live portal)
npm run test:failures                                    # failure messages, using a made-up account
npm run inspect                                          # MCP Inspector UI
```

Run compiled output (`tsc`), not `tsx`: esbuild's `__name` helper breaks functions that
Playwright serialises into the browser.

## How it works

- `src/portal.ts` owns one browser page, serialises tool calls, logs in on demand and
  re-logs in when the APEX session expires. Session ids in URLs are rewritten to the
  live session; document links carry session-bound checksums, so document ids are
  remembered from pages visited in the same session.
- `src/extract.ts` runs in the page. It walks APEX regions and reads display fields,
  classic reports, Interactive Grids (through the APEX model API, fetching all rows),
  card lists and links. Embedded pdf.js viewers reveal report PDFs.
- `src/pdf.ts` extracts PDF text with `pdf-parse`. It stubs the graphics classes pdf.js
  wants at load time, so the native canvas module is not needed and is left out of the bundle.
- `src/browser.ts` picks a browser: Playwright's Chromium, else Chrome, else Edge, else a
  one-time download.
- `src/config.ts` and `src/errors.ts` hold settings and the user-facing error messages.
- `manifest.json` and `scripts/pack.mjs` define and build the Claude Desktop extension.

Other Twinq-hosted portals use the same APEX application, so changing the portal address
may be enough for another VvE manager. That is untested.

This is an independent project, not affiliated with de HuisHouding or Twinq.
