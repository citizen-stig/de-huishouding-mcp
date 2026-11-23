// For each (listing page -> detail page id) pair, follow the first matching link and print the detail page.
import { config as loadEnv } from 'dotenv';
loadEnv({ quiet: true });
import { Portal } from '../dist/portal.js';
import { extractPage } from '../dist/extract.js';
import { pageToMarkdown } from '../dist/format.js';

const portal = new Portal({ baseUrl: process.env.TWINQ_BASE_URL ?? 'https://dehuishouding.twinq.nl', username: process.env.TWINQ_USERNAME!, password: process.env.TWINQ_PASSWORD! });
const pairs: [string, string, number][] = [
  ['1120', '1121', 0],
  ['1230', '1233', 0],
  ['1240', '1241', 0],
];
try {
  for (const [list, detail, idx] of pairs) {
    await portal.run(async (page) => {
      await portal.goto(page, { page: list });
      const c = await extractPage(page, { maxRows: 50, fetchAllRows: false });
      const links = c.regions.flatMap((r) => r.links).filter((l) => l.kind === 'page' && new RegExp(`p=610:${detail}:`).test(l.url));
      const link = links[idx];
      if (!link) {
        console.log(`\n##### ${list} -> ${detail}: no link found (${links.length})`);
        return;
      }
      await portal.goto(page, { url: link.url });
      const d = await extractPage(page, { maxRows: 6, fetchAllRows: false });
      const extra = await page.evaluate(() => {
        const clean = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();
        const body = document.querySelector('#t_Body_content') ?? document.body;
        const buttons = [...body.querySelectorAll('button, .t-Button, input[type=submit]')]
          .map((b) => clean((b as HTMLElement).innerText || b.getAttribute('title') || b.getAttribute('aria-label')))
          .filter((t) => t && !/^(zoeken|acties|herstellen|gegevens downloaden|maximaliseren|reset|sorteer.*|raster weergave|menu aanpassingen|settings|previous|next|alt\+page.*|selecteer kolommen.*|bewerken|wijzigingen opslaan|geselecteerde rij.*|aanpassingen van.*|rij toevoegen)$/i.test(t));
        const inputs = [...body.querySelectorAll('input:not([type=hidden]), textarea, select')]
          .filter((i) => !i.closest('.a-IG, .a-IRR-toolbar'))
          .map((i) => `${clean(i.closest('.t-Form-fieldContainer')?.querySelector('.t-Form-label, label')?.textContent) || i.id}<${(i as HTMLInputElement).type || i.tagName.toLowerCase()}>`);
        const tabs = [...body.querySelectorAll('.apex-rds a, .t-Tabs-link, [role=tab]')].map((t) => clean(t.textContent));
        return { buttons: [...new Set(buttons)], inputs: [...new Set(inputs)], tabs };
      });
      console.log(`\n##### ${list} -> ${detail} (${link.text.slice(0, 40)})`);
      console.log(pageToMarkdown(d).split('\n').slice(0, 70).join('\n').replace(/&cs=[^\s)]+/g, ''));
      if (extra.tabs.length) console.log('TABS:', extra.tabs.join(' | '));
      if (extra.inputs.length) console.log('INPUTS:', extra.inputs.join(', '));
      if (extra.buttons.length) console.log('BUTTONS:', extra.buttons.join(', '));
    });
  }
  // Meeting tabs
  await portal.run(async (page) => {
    await portal.goto(page, { page: '1080' });
    const c = await extractPage(page, { maxRows: 50, fetchAllRows: false });
    const link = c.regions.flatMap((r) => r.links).filter((l) => /p=610:1081:/.test(l.url))[1];
    await portal.goto(page, { url: link.url });
    for (const tab of ['Agenda', 'Notulen', 'Aan- en afwezigen', 'Actiepunten', 'Besluiten']) {
      await page.getByRole('button', { name: tab, exact: true }).first().click();
      await page.waitForLoadState('networkidle');
      await page.waitForTimeout(800);
      const d = await extractPage(page, { maxRows: 8, fetchAllRows: false });
      console.log(`\n##### MEETING TAB ${tab}  url=${page.url().replace(/&cs=.*/, '').slice(-60)}`);
      console.log(pageToMarkdown(d).split('\n').slice(3, 60).join('\n').replace(/&cs=[^\s)]+/g, ''));
    }
  });
} finally {
  await portal.close();
}
