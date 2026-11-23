#!/usr/bin/env node
import './stdio-guard.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { z } from 'zod';
import { loadConfig } from './config.js';
import { describeError, PortalError } from './errors.js';
import { pageToMarkdown } from './format.js';
import { pdfToText } from './pdf.js';
import { Portal } from './portal.js';

const cfg = loadConfig();
const portal = new Portal(cfg);

const server = new McpServer({ name: 'de-huishouding-mcp', version: cfg.version });

const text = (t: string) => ({ content: [{ type: 'text' as const, text: t }] });
const fail = (e: unknown) => {
  console.error(e);
  return {
    content: [{ type: 'text' as const, text: `The portal could not be read. Explain this to the user in plain language:\n${describeError(e)}` }],
    isError: true,
  };
};
/** Runs a tool body, reporting configuration problems and failures in plain language. */
async function guarded<T>(fn: () => Promise<T>) {
  try {
    if (cfg.problem) throw new PortalError(cfg.problem);
    return await fn();
  } catch (e) {
    return fail(e);
  }
}

/** Every tool only reads from the portal; nothing is ever changed there. */
const readOnly = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true };

const pageOpts = {
  max_rows: z.number().int().min(1).max(2000).default(200).describe('Maximum table rows to return per table'),
  pdf_text: z.boolean().default(true).describe('Extract text from PDFs embedded in the page (financial reports)'),
  select: z
    .record(z.string(), z.string())
    .optional()
    .describe('Set dropdown filters before reading, keyed by label or id, e.g. {"Kies boekjaar": "jan-2025 - dec-2025"}'),
};

server.registerTool(
  'list_pages',
  {
    title: 'List portal pages',
    description:
      'List all pages in the VvE portal navigation menu with their page ids and menu group. Use the page id or exact name with get_page.',
    annotations: readOnly,
  },
  () =>
    guarded(async () => {
      const nav = await portal.listPages();
      const lines = nav.map((n) => `- ${n.page}: ${n.name}${n.group ? `  (${n.group})` : ''}`);
      return text(['Pages (id: name (menu group)):', ...lines].join('\n'));
    }),
);

server.registerTool(
  'get_page',
  {
    title: 'Read a portal page',
    description:
      'Open a portal page and return its content as markdown: fields, tables (all rows), document cards, links and the text of any embedded PDF report. ' +
      'Identify the page by id or menu name (see list_pages) or by a URL returned from another page (meeting details, announcements). ' +
      'Pages with a year filter accept select={"Kies boekjaar": "..."}.',
    inputSchema: {
      page: z.string().optional().describe('Page id (e.g. "1180") or menu name (e.g. "Mijn saldo")'),
      url: z.string().optional().describe('Full portal URL from an earlier result (used instead of page)'),
      ...pageOpts,
    },
    annotations: readOnly,
  },
  ({ page, url, max_rows, pdf_text, select }) =>
    guarded(async () => {
      const content = await portal.getPage({ page, url }, { maxRows: max_rows, fetchAllRows: true, pdfText: pdf_text, select });
      return text(pageToMarkdown(content));
    }),
);

const docRef = {
  doc_id: z.string().optional().describe('Document id from a page listing (AI_LADH_NR)'),
  url: z.string().optional().describe('Document URL from a page listing (used instead of doc_id)'),
};
const docName = (doc: { filename?: string }, docId?: string) => doc.filename ?? `document-${docId ?? Date.now()}.bin`;

server.registerTool(
  'get_document',
  {
    title: 'Read a document',
    description:
      'Fetch a portal document (PDF) by its document id or URL as shown in get_page results ("[document id=123]") and return its text. ' +
      'Use save_document to store the file on the computer.',
    inputSchema: {
      ...docRef,
      max_chars: z.number().int().min(100).max(500000).default(60000).describe('Truncate extracted text to this many characters'),
    },
    annotations: readOnly,
  },
  ({ doc_id, url, max_chars }) =>
    guarded(async () => {
      const doc = await portal.getDocument({ docId: doc_id, url });
      const out: string[] = [`File: ${docName(doc, doc_id)}`, `Type: ${doc.contentType ?? 'unknown'}`, `Size: ${doc.data.length} bytes`];
      if (/pdf/i.test(doc.contentType ?? '') || doc.data.subarray(0, 4).toString('latin1') === '%PDF') {
        const t = await pdfToText(doc.data);
        out.push('', t.length > max_chars ? `${t.slice(0, max_chars)}\n\n[truncated, ${t.length} chars total]` : t);
      } else if (/^text\//.test(doc.contentType ?? '')) {
        out.push('', doc.data.toString('utf8').slice(0, max_chars));
      } else {
        out.push('', 'This file type cannot be shown as text. Use save_document to store it on the computer.');
      }
      return text(out.join('\n'));
    }),
);

server.registerTool(
  'save_document',
  {
    title: 'Save a document to the computer',
    description:
      `Download a portal document by its document id or URL and save it on this computer (in ${cfg.downloadDir}). ` +
      'Existing files are never overwritten. Returns the path of the saved file.',
    inputSchema: docRef,
    // Writes a new local file; nothing changes in the portal.
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
  },
  ({ doc_id, url }) =>
    guarded(async () => {
      const doc = await portal.getDocument({ docId: doc_id, url });
      const safe = docName(doc, doc_id).replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').replace(/^\.+/, '_');
      let path: string;
      try {
        mkdirSync(cfg.downloadDir, { recursive: true });
        const ext = extname(safe);
        const stem = safe.slice(0, safe.length - ext.length);
        path = join(cfg.downloadDir, safe);
        for (let n = 2; existsSync(path); n++) path = join(cfg.downloadDir, `${stem} (${n})${ext}`);
        writeFileSync(path, doc.data, { flag: 'wx' });
      } catch (e) {
        throw new PortalError(`The document could not be saved in ${cfg.downloadDir}. Check that the folder exists and is writable.`, String(e));
      }
      return text(`Saved to: ${path}\nSize: ${doc.data.length} bytes`);
    }),
);

server.registerTool(
  'screenshot',
  {
    title: 'Screenshot a portal page',
    description: 'Take a full-page screenshot of a portal page (or the current page if none given). Useful when get_page misses something.',
    inputSchema: {
      page: z.string().optional().describe('Page id or menu name'),
      url: z.string().optional().describe('Full portal URL'),
    },
    annotations: readOnly,
  },
  ({ page, url }) =>
    guarded(async () => {
      const png = await portal.screenshot({ page, url });
      return { content: [{ type: 'image' as const, data: png.toString('base64'), mimeType: 'image/png' }] };
    }),
);

// Convenience wrappers for the most common questions.
const shortcuts: { name: string; title: string; description: string; page: string }[] = [
  { name: 'get_my_balance', title: 'My balance', description: 'My VvE account: amounts due, paid and current balance, with the transaction list for a fiscal year.', page: 'Mijn saldo' },
  { name: 'list_meetings', title: 'Meetings', description: 'List owners\' meetings with dates and links to their detail pages (agenda, minutes, decisions, documents).', page: 'Vergaderingen' },
  { name: 'list_documents', title: 'Important documents', description: 'List the important VvE documents (policies, maintenance plans, deed of division) with document ids.', page: 'Belangrijke documenten' },
  { name: 'list_announcements', title: 'Announcements', description: 'List announcements from the VvE manager.', page: 'Mededelingen' },
  { name: 'list_repair_requests', title: 'Repair requests', description: 'List repair requests and work orders.', page: 'Reparatieverzoeken en opdrachten' },
  { name: 'get_balance_sheet', title: 'Balance sheet and results', description: 'The VvE balance sheet and profit/loss statement for a fiscal year, extracted from the PDF report.', page: 'Balans en resultaten' },
  { name: 'get_budget_vs_actual', title: 'Budget vs actual', description: 'Actual spending compared with the budget for a fiscal year, extracted from the report.', page: 'Werkelijk t.o.v. begroting' },
];
for (const s of shortcuts) {
  server.registerTool(
    s.name,
    {
      title: s.title,
      description: `${s.description} Equivalent to get_page with page="${s.page}".`,
      inputSchema: {
        fiscal_year: z.string().optional().describe('Fiscal year filter, e.g. "2025" or "jan-2025 - dec-2025", where the page offers one'),
        max_rows: pageOpts.max_rows,
      },
      annotations: readOnly,
    },
    ({ fiscal_year, max_rows }) =>
      guarded(async () => {
        const select = fiscal_year ? { 'Kies boekjaar': fiscal_year } : undefined;
        const content = await portal.getPage({ page: s.page }, { maxRows: max_rows, fetchAllRows: true, pdfText: true, select });
        return text(pageToMarkdown(content));
      }),
  );
}

async function main() {
  if (cfg.problem) console.error(`Configuration problem: ${cfg.problem}`);
  const transport = new StdioServerTransport();
  await server.connect(transport);
  const shutdown = async () => {
    await portal.close();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
  process.stdin.on('close', shutdown);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
