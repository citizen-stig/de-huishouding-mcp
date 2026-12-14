# de-huishouding-mcp

MCP server for the de HuisHouding VvE owner portal (`dehuishouding.twinq.nl`, a Twinq
portal built on Oracle APEX). The portal has no public API, so the server drives it with
a headless browser via Playwright, logs in with your owner account and turns pages into
markdown for an LLM.

The tools are intended for reading pages and documents, not submitting payments, votes
or repair requests. Login and dropdown filters can submit portal forms. Arbitrary page
URLs and filters are not a guarantee against every possible portal-side action.
`save_document` writes a document to your own disk when requested.

## Install in ChatGPT desktop

Use a local conversation in the ChatGPT desktop app. Its MCP settings support a local
STDIO server; this setup does not connect a web/cloud conversation to your computer.
See [OpenAI's MCP setup guide](https://learn.chatgpt.com/docs/extend/mcp).

1. Install **Node.js 24 LTS** and Google Chrome or Microsoft Edge. Windows 11 is the
   Windows target; the server also uses portable Node code on macOS and Linux.
2. Download `de-huishouding.zip` from a successful **Test and package** workflow run
   (repository → Actions → run → Artifacts). Extract the artifact wrapper, then extract
   `de-huishouding.zip` to a permanent folder. A maintainer can also attach these files
   to a GitHub Release. The download includes compiled code and dependencies; no build
   or `npm install` is needed.
3. Copy `.env.example` to `.env` in the extracted folder and enter your portal login.
   Keep this file private. Quote the password to preserve leading/trailing spaces and
   literal `#` characters, for example `TWINQ_PASSWORD=' my password # '`. Choose a quote
   style that does not occur in your password, or provide it through the client's
   environment settings instead. Never paste a real password into a chat.
4. In ChatGPT, open **Settings → MCP servers → Add server**, name it `de-huishouding`,
   and choose **STDIO**. Set the command to `node` and add the absolute path to
   `dist/index.js` as one argument. Save and select **Restart**. If Node cannot be found,
   use its full executable path as shown below.
5. Use `/mcp` to check the connection, then ask “What is my VvE balance?”

Example command and argument fields (replace the folder with yours):

| System | Command | One argument |
| --- | --- | --- |
| Windows | `C:\Program Files\nodejs\node.exe` | `C:\Users\Alice\Apps\de-huishouding\dist\index.js` |
| macOS / Linux | `node` (or the full Node path) | `/Users/alice/Apps/de-huishouding/dist/index.js` |

For Windows PowerShell, create and edit the configuration in the extracted folder:

```powershell
Copy-Item .env.example .env
notepad .env
```

Restart the MCP server after changing credentials. Keep `.env` when updating the
extracted folder; release archives contain only `.env.example`.

The `.mcpb` download below is for Claude Desktop. The ChatGPT ZIP currently uses manual
STDIO setup, not a one-click ChatGPT plugin. Packaging as a ChatGPT plugin is a separate
distribution option; public local-MCP submissions currently require approved-partner
access. See [OpenAI's desktop plugin guide](https://developers.openai.com/plugins/deploy/desktop-only).

## Install in Claude Desktop (no technical knowledge needed)

Download `de-huishouding.mcpb`, double-click it, click Install and fill in your portal
username and password. A step-by-step guide in Dutch is in [HANDLEIDING.md](HANDLEIDING.md);
what happens with your data is described in [PRIVACY.md](PRIVACY.md).

To build the bundle yourself:

```sh
npm ci
npm run pack        # writes build/de-huishouding.mcpb
```

The bundle contains the compiled server and its production dependencies. It needs a
Node runtime >=22.18 (normally provided by Claude Desktop). It uses the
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
npm ci
cp .env.example .env   # fill in your portal credentials
npm run build
```

The `.env` file is read from the project root regardless of the working directory the
client starts the server from. Environment variables override it.

| Variable | Meaning |
| --- | --- |
| `TWINQ_USERNAME`, `TWINQ_PASSWORD` | Portal login (required) |
| `TWINQ_BASE_URL` | Trusted HTTPS portal origin, default `https://dehuishouding.twinq.nl`; no path, query or embedded credentials |
| `TWINQ_DOWNLOAD_DIR` | Folder for `save_document`, default `~/Downloads/de HuisHouding` |
| `TWINQ_HEADLESS` | `false` shows the browser window |
| `TWINQ_BROWSER_PATH` | Use a specific Chrome/Chromium executable |

`TWINQ_BASE_URL` is also the origin restriction: page/document URLs and redirects to
other origins are blocked before sending a request. No extra trusted-host setting is
needed for the current portal. A portal requiring a separate document host or external
assets needs explicit support; do not work around this with a wildcard allowlist.
Passwords supplied through environment variables are preserved exactly. For `.env`,
quote passwords as described above because the dotenv format trims unquoted values.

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
  are made until the server restarts with new settings, reducing the risk of account lockout.
- Portal unreachable, slow or changed: a short explanation plus one line of technical detail.
- No browser on the computer: a one-time Chromium download starts in the background.

The browser closes after 10 minutes without a tool call and starts again on the next one.
Document listing locations and filters are remembered for the lifetime of the server.
After session expiry or idle browser closure, the server revisits the listing and fetches
a fresh signed document link. If the source is unknown, the document has disappeared,
or the source page itself needs a new signed link, it asks you to reopen the listing.

## Packaging and CI

The [Test and package workflow](.github/workflows/ci.yml) runs offline regression tests,
a loopback browser test, packaging, and a check of the extracted ZIP on Windows and Linux.
It needs no portal credentials. Successful runs upload `de-huishouding.mcpb`,
`de-huishouding.zip` and `SHA256SUMS`, retained for 30 days. For permanent public downloads,
attach these files from a successful run to a GitHub Release.

```sh
npm ci
npm test
npm run pack
npm run test:bundle
```

`npm run pack` builds before packaging and stages an explicit set of files. It excludes
your `.env`, downloads and development files. The ZIP and MCPB contain the same payload;
Node itself is not bundled. `npm pack` separately creates an npm tarball and runs a
`prepack` build so its executable cannot be omitted by forgetting the build step.

## Development

```sh
npm run smoke -- pages                                   # list menu
npm run smoke -- page "Mijn saldo" '{"Kies boekjaar":"2024"}'
npm run smoke -- doc 107874800                           # download by id
npm test                                                 # offline regression tests; no account needed
npm run test:live                                         # drive the server over stdio (live portal)
npm run test:browser                                      # loopback Chromium test; no portal account
npm run test:failures                                    # failure messages, using a made-up account
npm run inspect                                          # MCP Inspector UI
```

Run compiled output (`tsc`), not `tsx`: esbuild's `__name` helper breaks functions that
Playwright serialises into the browser.

## How it works

- `src/portal.ts` owns one browser page, serialises tool calls, logs in on demand and
  re-logs in when the APEX session expires. Session ids in URLs are rewritten to the
  live session only after origin validation; document links carry session-bound
  checksums, so source listings and filters are remembered to reacquire them after login.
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
