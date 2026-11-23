import type { Link, PageContent, Table } from './types.js';

function esc(s: string): string {
  return s.replace(/\|/g, '\\|').replace(/\n/g, ' ');
}

function tableToMarkdown(t: Table): string {
  if (!t.headers.length && !t.rows.length) return '';
  const headers = t.headers.length ? t.headers : t.rows[0]?.map((_, i) => `col${i + 1}`) ?? [];
  const lines = [
    `| ${headers.map(esc).join(' | ')} |`,
    `| ${headers.map(() => '---').join(' | ')} |`,
    ...t.rows.map((r) => `| ${r.map(esc).join(' | ')} |`),
  ];
  if (t.truncated) lines.push(`_${t.rows.length} of ${t.total} rows shown_`);
  else if (t.total > 0) lines.push(`_${t.total} rows_`);
  return lines.join('\n');
}

function linkToMarkdown(l: Link): string {
  const tag = l.kind === 'document' ? `document${l.docId ? ` id=${l.docId}` : ''}` : l.kind;
  return `- ${l.text || '(no title)'} [${tag}]: ${l.url}`;
}

export function pageToMarkdown(p: PageContent): string {
  const out: string[] = [`# ${p.heading || p.title}`, ...(p.vve ? [`VvE: ${p.vve}`] : []), `URL: ${p.url}`, ''];

  for (const r of p.regions) {
    if (r.title) out.push(`## ${r.title}`);
    for (const f of r.fields) out.push(`- **${f.label}**: ${f.value}`);
    if (r.fields.length) out.push('');
    for (const t of r.tables) {
      const md = tableToMarkdown(t);
      if (md) out.push(md, '');
    }
    for (const c of r.cards) {
      const line = [`- **${c.title}**`];
      if (c.description) line.push(c.description);
      if (c.info) line.push(`(${c.info})`);
      if (c.link) line.push(`[${c.link.kind}${c.link.docId ? ` id=${c.link.docId}` : ''}]: ${c.link.url}`);
      out.push(line.join(' '));
    }
    if (r.cards.length) out.push('');
    if (r.text) out.push(r.text, '');
    if (r.links.length) {
      out.push('Links:', ...r.links.map(linkToMarkdown), '');
    }
  }

  if (p.selects.length) {
    out.push('## Filters (pass as the select parameter, keyed by label)');
    for (const s of p.selects) out.push(`- **${s.label}** (id ${s.id}): selected "${s.selected}"; options: ${s.options.join(' | ')}`);
    out.push('');
  }

  for (const pdf of p.pdfs) {
    out.push(`## Embedded PDF`, `URL: ${pdf.url}`);
    if (pdf.error) out.push(`Error extracting text: ${pdf.error}`);
    if (pdf.text) out.push('', '```', pdf.text, '```');
    out.push('');
  }

  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}
