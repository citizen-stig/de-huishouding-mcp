import type { Page } from 'playwright-core';
import type { ExtractOptions, NavEntry, PageContent } from './types.js';

/**
 * Runs inside the browser. Walks the APEX page and returns a structured
 * description of every content region: display fields, classic reports,
 * interactive grids (via the APEX model API), card lists, links and PDFs.
 */
export async function extractPage(page: Page, opts: ExtractOptions): Promise<PageContent> {
  return page.evaluate(async (opts) => {
    const w = window as any;
    const clean = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();
    const abs = (h: string) => new URL(h, location.href).href;
    const REGION_SEL = '.t-Region, .t-IRR-region';
    const SKIP_TITLES = new Set(['context', 'gerelateerd', 'dummy button region']);

    function parseLink(a: Element) {
      const href = a.getAttribute('href') ?? '';
      const text = clean((a as HTMLElement).innerText || a.textContent);
      let m = href.match(/twinq\.navigation\.(?:blank|go|open)\('([^']+)'\)/);
      if (m) {
        const url = abs(m[1].replace(/&amp;/g, '&'));
        const d = url.match(/AI_LADH_NR:(\d+)/);
        if (/OPEN_DOC/.test(url) || d) return { text, kind: 'document' as const, url, docId: d?.[1] };
        return { text, kind: 'page' as const, url };
      }
      m = href.match(/#action\$a-dialog-open\?url=([^&]+)/);
      if (m) return { text, kind: 'page' as const, url: abs(decodeURIComponent(m[1])) };
      if (!href || href.startsWith('javascript:') || href.startsWith('#')) return null;
      const url = abs(href);
      if (/apex_authentication\.logout|SET_SESSION_SCREEN_READER/.test(url)) return null;
      if (url.includes('/apex/f?p=')) return { text, kind: 'page' as const, url };
      return { text, kind: 'external' as const, url };
    }

    function htmlToText(html: string): { text: string; links: any[] } {
      const div = document.createElement('div');
      div.innerHTML = html;
      const links = [...div.querySelectorAll('a')].map(parseLink).filter(Boolean);
      return { text: clean(div.textContent), links };
    }

    function cellValue(v: any): { text: string; links: any[] } {
      if (v === null || v === undefined) return { text: '', links: [] };
      if (typeof v === 'object') v = v.d ?? v.v ?? '';
      const s = String(v);
      if (s.includes('<')) return htmlToText(s);
      return { text: clean(s), links: [] };
    }

    async function readGrid(el: Element) {
      const grid = w.apex.jQuery(el).interactiveGrid('getViews').grid;
      const model = grid.model;
      if (opts.fetchAllRows && typeof model.fetchAll === 'function') {
        await new Promise<void>((resolve) => {
          const t = setTimeout(resolve, 30000);
          try {
            model.fetchAll((st: any) => {
              if (!st || st.done) {
                clearTimeout(t);
                resolve();
              }
            });
          } catch {
            clearTimeout(t);
            resolve();
          }
        });
      }
      const cols = grid.view$
        .grid('getColumns')
        .filter((c: any) => !c.hidden && c.property !== '_meta' && c.heading !== undefined)
        .map((c: any) => ({ property: c.property, heading: clean(c.heading) || c.property }));
      const rows: string[][] = [];
      const links: any[] = [];
      let count = 0;
      model.forEach((rec: any) => {
        count++;
        if (rows.length >= opts.maxRows) return;
        const row = cols.map((c: any) => {
          const cv = cellValue(model.getValue(rec, c.property));
          links.push(...cv.links);
          return cv.text;
        });
        rows.push(row);
      });
      for (const a of el.querySelectorAll('a')) {
        const l = parseLink(a);
        if (l && l.text) links.push(l);
      }
      const total = typeof model.getTotalRecords === 'function' ? model.getTotalRecords() : count;
      return {
        table: { headers: cols.map((c: any) => c.heading), rows, total: total >= 0 ? total : count, truncated: rows.length < Math.max(total, count) },
        links,
      };
    }

    function readClassicTable(t: HTMLTableElement) {
      const headers = [...t.querySelectorAll('thead th, tr:first-child th')].map((th) => clean(th.textContent));
      const links: any[] = [];
      const bodyRows = [...t.querySelectorAll('tbody tr')].filter((tr) => tr.querySelector('td'));
      const rows = bodyRows.slice(0, opts.maxRows).map((tr) =>
        [...tr.querySelectorAll('td')].map((td) => {
          links.push(...[...td.querySelectorAll('a')].map(parseLink).filter(Boolean));
          return clean((td as HTMLElement).innerText);
        }),
      );
      return { table: { headers, rows, total: bodyRows.length, truncated: rows.length < bodyRows.length }, links };
    }

    const body = document.querySelector('#t_Body_content') ?? document.body;
    const regions: any[] = [];
    const seenLinks = new Set<string>();

    for (const region of [...body.querySelectorAll(REGION_SEL)]) {
      const own = (el: Element) => el.closest(REGION_SEL) === region;
      const titleEl = [...region.querySelectorAll('.t-Region-title')].find(own);
      const title = clean(titleEl?.textContent);
      if (SKIP_TITLES.has(title.toLowerCase())) continue;

      const fields: any[] = [];
      for (const c of [...region.querySelectorAll('.t-Form-fieldContainer')].filter(own)) {
        const label = clean(c.querySelector('.t-Form-label, label')?.textContent);
        const cont = c.querySelector('.t-Form-inputContainer') ?? c;
        const sel = cont.querySelector('select') as HTMLSelectElement | null;
        const inp = cont.querySelector('input:not([type=hidden]), textarea') as HTMLInputElement | null;
        let value: string;
        if (sel) value = clean(sel.selectedOptions[0]?.text);
        else if (inp) value = inp.type === 'checkbox' || inp.type === 'radio' ? (inp.checked ? 'ja' : 'nee') : inp.value;
        else value = clean((cont as HTMLElement).innerText);
        for (const a of cont.querySelectorAll('a')) {
          const l = parseLink(a);
          if (l && !seenLinks.has(l.url)) {
            seenLinks.add(l.url);
            (region as any).__links = [...((region as any).__links ?? []), l];
          }
        }
        if (!label && inp && (inp.type === 'checkbox' || inp.type === 'radio')) continue;
        if (label || value) fields.push({ label, value });
      }

      const tables: any[] = [];
      const links: any[] = (region as any).__links ?? [];
      for (const el of [...region.querySelectorAll('.a-IG')].filter(own)) {
        try {
          const r = await readGrid(el);
          tables.push(r.table);
          links.push(...r.links);
        } catch (e) {
          tables.push({ headers: ['error'], rows: [[String(e)]], total: 1, truncated: false });
        }
      }
      for (const t of [...region.querySelectorAll('table.t-Report-report')].filter(own)) {
        const r = readClassicTable(t as HTMLTableElement);
        tables.push(r.table);
        links.push(...r.links);
      }

      const cards: any[] = [];
      for (const c of [...region.querySelectorAll('.t-Cards-item')].filter(own)) {
        const a = c.querySelector('a.t-Card-wrap, a');
        cards.push({
          title: clean((c.querySelector('.t-Card-titleWrap') as HTMLElement | null)?.innerText ?? c.querySelector('.t-Card-title')?.textContent),
          description: clean((c.querySelector('.t-Card-desc') as HTMLElement | null)?.innerText),
          info: clean((c.querySelector('.t-Card-info') as HTMLElement | null)?.innerText),
          link: a ? parseLink(a) ?? undefined : undefined,
        });
      }

      // Remaining links in the region body (not inside grids/cards/fields).
      const bodyEl = [...region.querySelectorAll('.t-Region-body')].find(own) ?? region;
      for (const a of bodyEl.querySelectorAll('a')) {
        if (a.closest('.a-IG, .t-Cards-item, .t-Form-fieldContainer, table.t-Report-report')) continue;
        const l = parseLink(a);
        if (l && l.text && !seenLinks.has(l.url)) {
          seenLinks.add(l.url);
          links.push(l);
        }
      }

      let text = '';
      if (!fields.length && !tables.length && !cards.length) {
        const clone = bodyEl.cloneNode(true) as HTMLElement;
        clone.querySelectorAll(`script, style, embed, iframe, select, button, .a-IG, .t-Cards, ${REGION_SEL}`).forEach((n) => n.remove());
        text = (clone.textContent ?? '').replace(/[ \t]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim().slice(0, 6000);
        if (text.toLowerCase() === title.toLowerCase()) text = '';
      }

      if (fields.length || tables.length || cards.length || text || links.length) {
        const dedup = new Map<string, any>();
        for (const l of links) if (l && !dedup.has(l.url)) dedup.set(l.url, l);
        regions.push({ title, fields, tables, cards, links: [...dedup.values()], text });
      }
    }

    const selects = [...body.querySelectorAll('select')].map((s) => {
      const c = s.closest('.t-Form-fieldContainer');
      return {
        id: s.id,
        label: clean(c?.querySelector('.t-Form-label, label')?.textContent) || s.id,
        selected: clean(s.selectedOptions[0]?.text),
        options: [...s.options].map((o) => clean(o.text)).filter(Boolean),
      };
    });

    const pdfs: any[] = [];
    for (const el of document.querySelectorAll('embed[src], iframe[src], [data-url]')) {
      const src = el.getAttribute('src') || el.getAttribute('data-url') || '';
      if (!src) continue;
      const m = src.match(/[?&]file=([^&]+)/);
      const url = m ? decodeURIComponent(m[1]) : src;
      if (/\.pdf(\?|$)|\/twinq\/show\//i.test(url) && !pdfs.some((p) => p.url === url)) pdfs.push({ url: abs(url) });
    }

    return {
      url: location.href,
      title: document.title,
      heading: clean(document.title),
      vve: clean((document.querySelector('.t-HeroRegion') as HTMLElement | null)?.innerText?.split('\n')[0]),
      regions,
      selects,
      pdfs,
    };
  }, opts);
}

/** Reads the Twinq mega menu into a flat list of pages with their menu group. */
export async function extractNav(page: Page): Promise<NavEntry[]> {
  return page.evaluate(() => {
    const clean = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();
    const out: { name: string; page: string; group: string }[] = [];
    const seen = new Set<string>();
    for (const a of document.querySelectorAll('.mega-menu a[href*="f?p="]')) {
      const m = (a.getAttribute('href') ?? '').match(/f\?p=([^:]+):([^:]+):/);
      if (!m) continue;
      const name = clean(a.textContent);
      const key = m[1] + ':' + m[2];
      if (!name || seen.has(key)) continue;
      seen.add(key);
      const groups: string[] = [];
      let li: Element | null = a.closest('li');
      while (li) {
        const parentUl = li.parentElement?.closest('li');
        if (!parentUl) break;
        groups.unshift(clean(parentUl.querySelector(':scope > a')?.textContent));
        li = parentUl;
      }
      out.push({ name, page: m[1] === '610' ? m[2] : `${m[1]}:${m[2]}`, group: groups.filter(Boolean).join(' > ') });
    }
    return out;
  });
}
