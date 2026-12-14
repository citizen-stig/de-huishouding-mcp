# Privacy

This server lets your assistant read your VvE owner portal (de HuisHouding, hosted by Twinq)
on your behalf. It runs entirely on your own computer.

## What it does with your data

- **Login details.** In the manual ChatGPT/local MCP setup, credentials are supplied
  through environment settings or a local `.env` file. A `.env` file is plaintext, not
  encrypted storage: do not share it or include it in releases. The Claude Desktop
  extension uses Claude's sensitive-setting storage. Credentials are sent to the
  configured HTTPS portal. Page and document requests are restricted to that origin;
  change it only to a portal you trust. No credentials are sent to the project author.
- **Portal content.** When you ask a question, the server opens the relevant
  portal pages in a hidden browser on your computer and hands their text to your assistant. That
  text can include your balance and payments, names and apartments of other owners,
  meeting minutes and VvE documents. It becomes part of your conversation and
  is handled like anything else you type or attach in a chat, under the terms of your
  ChatGPT or Claude account.
- **Saved files.** Documents are written to your computer only when you ask Claude to
  save one (by default in `Downloads/de HuisHouding`). Existing files are not overwritten.

## What it does not do

- It provides tools intended for reading, rather than dedicated tools for payments,
  votes or repair requests. Login and filter changes can submit forms, and arbitrary
  page URLs/filters are not a guarantee against all portal-side effects.
- It has no server of its own, collects no usage statistics and sends no data to its
  author.
- Browser cookies, document links and source-page/filter metadata are held in memory
  during operation. Source metadata survives an idle browser restart and is discarded
  when the server exits. Saved documents and conversation history remain until removed.

## Good to know

- The owner register contains personal data of your neighbours. Share conversations that
  include it with the same care as the portal itself.
- If no Chrome or Edge browser is installed, the extension downloads a Chromium browser
  once from Playwright's download servers (Microsoft).
- This is an independent project, not affiliated with or endorsed by de HuisHouding or
  Twinq.

## Removing it

For ChatGPT, remove the MCP server entry and delete the extracted folder and its `.env`
file. Remove any credentials you entered separately in client settings. For Claude,
uninstall the extension under Settings > Extensions and remove its saved credentials.
Files you saved stay in your Downloads folder.
