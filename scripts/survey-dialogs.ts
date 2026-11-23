// Visit dialog pages opened by buttons/cards on a detail page (meeting tabs, MJOP tabs, announcement).
import { config as loadEnv } from 'dotenv';
loadEnv({ quiet: true });
import { Portal } from '../dist/portal.js';
import { extractPage } from '../dist/extract.js';
import { pageToMarkdown } from '../dist/format.js';

const portal = new Portal({ baseUrl: process.env.TWINQ_BASE_URL ?? 'https://dehuishouding.twinq.nl', username: process.env.TWINQ_USERNAME!, password: process.env.TWINQ_PASSWORD! });

async function dialogUrls(page: any): Promise<{ text: string; url: string }[]> {
  return page.evaluate(() => {
    const out: { text: string; url: string }[] = [];
    const clean = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();
    for (const b of document.querySelectorAll('[onclick*="dialog-open"], a[href*="dialog-open"]')) {
      const src = b.getAttribute('onclick') ?? b.getAttribute('href') ?? '';
      const m = src.match(/dialog-open\?url=([^&'"]+)/);
      if (!m) continue;
      let u = m[1];
      try { u = JSON.parse(`"${u}"`); } catch {}
      u = decodeURIComponent(u);
      out.push({ text: clean((b as HTMLElement).innerText), url: new URL(u, location.href).href });
    }
    return out;
  });
}

async function show(page: any, label: string, url: string) {
  await portal.goto(page, { url });
  const d = await extractPage(page, { maxRows: 10, fetchAllRows: true });
  console.log(`\n##### ${label}  [${url.match(/p=(\d+:\d+)/)?.[1]}]`);
  console.log(pageToMarkdown(d).split('\n').slice(2, 70).join('\n').replace(/&cs=[^\s)]+/g, '').replace(/\n{2,}/g, '\n'));
}

try {
  await portal.run(async (page) => {
    // Meeting: past meeting (2nd link)
    await portal.goto(page, { page: '1080' });
    let c = await extractPage(page, { maxRows: 50, fetchAllRows: false });
    const meeting = c.regions.flatMap((r) => r.links).filter((l) => /p=610:1081:/.test(l.url))[1];
    await portal.goto(page, { url: meeting.url });
    const tabs = await dialogUrls(page);
    console.log('MEETING DIALOGS:', tabs.map((t) => `${t.text} -> ${t.url.match(/p=(\d+:\d+)/)?.[1]}`).join(', '));
    for (const t of tabs) await show(page, `MEETING ${t.text}`, t.url);

    // Upcoming meeting: any actions (voting, attendance)?
    await portal.goto(page, { page: '1080' });
    c = await extractPage(page, { maxRows: 50, fetchAllRows: false });
    const upcoming = c.regions.flatMap((r) => r.links).filter((l) => /p=610:1081:/.test(l.url))[0];
    await portal.goto(page, { url: upcoming.url });
    const up = await dialogUrls(page);
    console.log('\nUPCOMING MEETING DIALOGS:', up.map((t) => `${t.text} -> ${t.url.match(/p=(\d+:\d+)/)?.[1]}`).join(', '));
    for (const t of up.slice(0, 2)) await show(page, `UPCOMING ${t.text}`, t.url);

    // MJOP
    await portal.goto(page, { page: '1160' });
    c = await extractPage(page, { maxRows: 50, fetchAllRows: false });
    const mjop = c.regions.flatMap((r) => r.links).find((l) => /p=610:1161:/.test(l.url))!;
    await portal.goto(page, { url: mjop.url });
    const mj = await dialogUrls(page);
    console.log('\nMJOP DIALOGS:', mj.map((t) => `${t.text} -> ${t.url.match(/p=(\d+:\d+)/)?.[1]}`).join(', '));
    for (const t of mj) await show(page, `MJOP ${t.text}`, t.url);

    // Announcement card
    await portal.goto(page, { page: '1120' });
    const ann = await dialogUrls(page);
    console.log('\nANNOUNCEMENT DIALOGS:', ann.map((t) => `${t.text.slice(0, 30)} -> ${t.url.match(/p=(\d+:\d+)/)?.[1]}`).join(', '));
    for (const t of ann.slice(0, 2)) await show(page, `ANNOUNCEMENT ${t.text.slice(0, 30)}`, t.url);

    // Declaration detail + Mijn gegevens dialogs
    await portal.goto(page, { page: '1240' });
    const dec = await dialogUrls(page);
    console.log('\nDECLARATION DIALOGS:', dec.map((t) => `${t.text.slice(0, 30)} -> ${t.url.match(/p=(\d+:\d+)/)?.[1]}`).join(', '));
    for (const t of dec.slice(0, 1)) await show(page, `DECLARATION ${t.text.slice(0, 30)}`, t.url);
    await portal.goto(page, { page: '1230' });
    const me = await dialogUrls(page);
    console.log('\nMIJN GEGEVENS DIALOGS:', me.map((t) => `${t.text.slice(0, 30)} -> ${t.url.match(/p=(\d+:\d+)/)?.[1]}`).join(', '));
    for (const t of me.filter((x) => /adres|contact/i.test(x.text))) await show(page, `MIJN GEGEVENS ${t.text}`, t.url);
  });
} finally {
  await portal.close();
}
