// Checks the plain-language messages for common failures. Uses a made-up account, so it
// never risks locking a real one. Run after `npm run build`: node scripts/failure-test.ts
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

async function withServer(label: string, env: Record<string, string>, calls: [string, Record<string, unknown>][]) {
  console.log(`\n=== ${label}`);
  const transport = new StdioClientTransport({ command: 'node', args: ['dist/index.js'], env: { ...process.env, ...env } as Record<string, string>, stderr: 'ignore' });
  const client = new Client({ name: 'failure-test', version: '0.0.0' });
  await client.connect(transport);
  for (const [name, args] of calls) {
    const t = Date.now();
    const r: any = await client.callTool({ name, arguments: args });
    console.log(`[${name} isError=${!!r.isError} ${Date.now() - t}ms] ${String(r.content?.[0]?.text).slice(0, 600)}`);
  }
  await client.close();
}

const only = process.argv[2];
const run = (k: string) => !only || only === k;

if (run('config')) await withServer('missing credentials', { TWINQ_USERNAME: '', TWINQ_PASSWORD: '${user_config.password}' }, [['list_pages', {}]]);
if (run('login'))
  await withServer('rejected login (second call must not retry)', { TWINQ_USERNAME: 'no-such-user-mcp-test', TWINQ_PASSWORD: 'wrong' }, [
    ['list_pages', {}],
    ['get_my_balance', {}],
  ]);
if (run('network')) await withServer('unreachable portal', { TWINQ_BASE_URL: 'https://portal.invalid' }, [['list_pages', {}]]);
if (run('save')) {
  const dir = mkdtempSync(join(tmpdir(), 'huishouding-save-'));
  await withServer('save a document twice', { TWINQ_DOWNLOAD_DIR: dir }, [
    ['list_documents', { max_rows: 5 }],
    ['save_document', { doc_id: process.argv[3] ?? '107874800' }],
    ['save_document', { doc_id: process.argv[3] ?? '107874800' }],
    ['save_document', { doc_id: '1' }],
  ]);
  console.log('saved files:', readdirSync(dir));
}
// Opt-in (downloads ~150 MB): node scripts/failure-test.ts browser
// Simulates a computer without any browser and waits for the one-time download.
if (only === 'browser') {
  const dir = mkdtempSync(join(tmpdir(), 'huishouding-browsers-'));
  console.log(`\n=== no browser installed (PLAYWRIGHT_BROWSERS_PATH=${dir})`);
  const transport = new StdioClientTransport({ command: 'node', args: ['dist/index.js'], env: { ...process.env, PLAYWRIGHT_BROWSERS_PATH: dir } as Record<string, string>, stderr: 'ignore' });
  const client = new Client({ name: 'failure-test', version: '0.0.0' });
  await client.connect(transport);
  for (let i = 0; i < 40; i++) {
    const r: any = await client.callTool({ name: 'list_pages', arguments: {} });
    console.log(`[attempt ${i + 1} isError=${!!r.isError}] ${String(r.content?.[0]?.text).slice(0, 260)}`);
    if (!r.isError) break;
    await new Promise((res) => setTimeout(res, 15000));
  }
  await client.close();
}
