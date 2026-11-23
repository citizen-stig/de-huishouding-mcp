// Visits every menu page and prints a compact inventory: regions, tables, fields, forms, buttons, links.
import { config as loadEnv } from 'dotenv';
loadEnv({ quiet: true });
import { Portal } from '../dist/portal.js';
import { extractPage } from '../dist/extract.js';

const portal = new Portal({ baseUrl: process.env.TWINQ_BASE_URL ?? 'https://dehuishouding.twinq.nl', username: process.env.TWINQ_USERNAME!, password: process.env.TWINQ_PASSWORD! });
const only = process.argv.slice(2);
try {
  const nav = await portal.listPages();
  for (const n of nav) {
    if (only.length && !only.includes(n.page)) continue;
    await portal.run(async (page) => {
      try {
        await portal.goto(page, { page: n.page });
      } catch (e) {
        console.log(`\n### ${n.page} ${n.name} — ERROR ${e}`);
        return;
      }
      const c = await extractPage(page, { maxRows: 3, fetchAllRows: false });
      const extra = await page.evaluate(() => {
        const clean = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();
        const body = document.querySelector('#t_Body_content') ?? document.body;
        const buttons = [...body.querySelectorAll('button, .t-Button, input[type=submit]')]
          .map((b) => clean((b as HTMLElement).innerText || b.getAttribute('title') || b.getAttribute('aria-label')))
          .filter((t) => t && !/^(zoeken|acties|herstellen|gegevens downloaden|maximaliseren|reset)$/i.test(t));
        const inputs = [...body.querySelectorAll('input:not([type=hidden]):not([type=button]), textarea, select')]
          .filter((i) => !i.closest('.a-IG, .a-IRR-toolbar, .t-Region--sidebar'))
          .map((i) => {
            const c = i.closest('.t-Form-fieldContainer');
            const label = clean(c?.querySelector('.t-Form-label, label')?.textContent);
            return `${label || i.id || '?'}<${i.tagName.toLowerCase()}${(i as HTMLInputElement).type ? ':' + (i as HTMLInputElement).type : ''}>`;
          });
        const dialogs = [...body.querySelectorAll('a[href*="dialog-open"], a[href*="OPEN_DOC"]')].length;
        const err = clean(document.querySelector('.t-Alert--warning, .t-Alert--danger, .a-Notification')?.textContent);
        return { buttons: [...new Set(buttons)], inputs: [...new Set(inputs)], dialogs, err };
      });
      const lines: string[] = [`\n### ${n.page} ${n.name}  [${n.group}]`];
      if (extra.err) lines.push(`  ALERT: ${extra.err.slice(0, 150)}`);
      for (const r of c.regions) {
        const parts: string[] = [];
        if (r.fields.length) parts.push(`fields: ${r.fields.map((f) => `${f.label}=${f.value.slice(0, 40)}`).join('; ').slice(0, 300)}`);
        for (const t of r.tables) parts.push(`table(${t.total} rows): ${t.headers.join(' | ')}${t.rows[0] ? `  e.g. ${t.rows[0].join(' | ').slice(0, 160)}` : ''}`);
        if (r.cards.length) parts.push(`cards(${r.cards.length}): ${r.cards.slice(0, 3).map((k) => `${k.title.slice(0, 50)}${k.link ? ` [${k.link.kind}]` : ''}`).join(' / ')}`);
        if (r.text) parts.push(`text: ${r.text.replace(/\n/g, ' / ').slice(0, 200)}`);
        const pageLinks = r.links.filter((l) => l.kind === 'page');
        if (pageLinks.length) parts.push(`page-links(${pageLinks.length}): ${pageLinks.slice(0, 3).map((l) => `${l.text.slice(0, 30)} -> ${l.url.match(/p=(\d+:\d+)/)?.[1]}`).join(', ')}`);
        if (parts.length) lines.push(`  [${r.title || '-'}] ${parts.join(' || ')}`);
      }
      if (c.selects.length) lines.push(`  selects: ${c.selects.map((s) => `${s.label}(${s.options.length})`).join(', ')}`);
      if (c.pdfs.length) lines.push(`  pdfs: ${c.pdfs.length}`);
      if (extra.inputs.length) lines.push(`  inputs: ${extra.inputs.join(', ').slice(0, 400)}`);
      if (extra.buttons.length) lines.push(`  buttons: ${extra.buttons.join(', ').slice(0, 300)}`);
      if (extra.dialogs) lines.push(`  dialog/doc links: ${extra.dialogs}`);
      console.log(lines.join('\n'));
    });
  }
} finally {
  await portal.close();
}
