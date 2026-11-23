// Quick end-to-end check of the Portal class without the MCP transport.
import { config as loadEnv } from 'dotenv';
loadEnv({ quiet: true });
import { Portal } from '../dist/portal.js';
import { pageToMarkdown } from '../dist/format.js';

const portal = new Portal({ baseUrl: process.env.TWINQ_BASE_URL ?? 'https://dehuishouding.twinq.nl', username: process.env.TWINQ_USERNAME!, password: process.env.TWINQ_PASSWORD! });
const what = process.argv[2] ?? 'pages';
const arg = process.argv[3];
try {
  if (what === 'pages') {
    for (const n of await portal.listPages()) console.log(`${n.page}\t${n.name}\t${n.group}`);
  } else if (what === 'page') {
    const select = process.argv[4] ? JSON.parse(process.argv[4]) : undefined;
    const c = await portal.getPage(arg!.startsWith('http') ? { url: arg } : { page: arg }, { maxRows: 50, fetchAllRows: true, pdfText: true, select });
    console.log(pageToMarkdown(c));
  } else if (what === 'doc') {
    await portal.getPage({ page: 'Belangrijke documenten' }, { maxRows: 5, fetchAllRows: false, pdfText: false });
    const d = await portal.getDocument({ docId: arg });
    console.log(d.filename, d.contentType, d.data.length);
  }
} finally {
  await portal.close();
}
