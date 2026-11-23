# Privacy

This extension lets Claude read your VvE owner portal (de HuisHouding, hosted by Twinq)
on your behalf. It runs entirely on your own computer.

## What it does with your data

- **Login details.** Your portal username and password are entered in Claude Desktop,
  which keeps the password in your operating system's secure storage (Keychain on macOS,
  Credential Manager on Windows). The extension sends them only to the portal's own login
  page. They are not sent to the author of this extension or to anyone else.
- **Portal content.** When you ask Claude a question, the extension opens the relevant
  portal pages in a hidden browser on your computer and hands their text to Claude. That
  text can include your balance and payments, names and apartments of other owners,
  meeting minutes and VvE documents. It becomes part of your conversation with Claude and
  is handled like anything else you type or attach in a chat, under the terms of your
  Claude account.
- **Saved files.** Documents are written to your computer only when you ask Claude to
  save one (by default in `Downloads/de HuisHouding`). Existing files are not overwritten.

## What it does not do

- It does not change anything in the portal. It only logs in and reads; it never submits
  forms, payments, votes or repair requests.
- It has no server of its own, collects no usage statistics and sends no data to its
  author.
- It does not keep a copy of portal content between sessions.

## Good to know

- The owner register contains personal data of your neighbours. Share conversations that
  include it with the same care as the portal itself.
- If no Chrome or Edge browser is installed, the extension downloads a Chromium browser
  once from Playwright's download servers (Microsoft).
- This is an independent project, not affiliated with or endorsed by de HuisHouding or
  Twinq.

## Removing it

Uninstall the extension in Claude Desktop under Settings > Extensions. This also removes
the stored login details. Files you saved stay in your Downloads folder.
