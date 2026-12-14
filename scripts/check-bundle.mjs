// Verify the actual downloadable ZIP in a fresh directory, without portal access.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { samplePdf } from '../tests/sample-pdf.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(join(tmpdir(), 'huishouding bundle '));
const bundle = join(work, 'extracted');
const require = createRequire(import.meta.url);
const cli = join(dirname(require.resolve('@anthropic-ai/mcpb')), 'cli', 'cli.js');
const client = new Client({ name: 'bundle-check', version: '1' });
try {
  for (const line of readFileSync(join(root, 'build', 'SHA256SUMS'), 'utf8').trim().split('\n')) {
    const [expected, filename] = line.split('  ');
    assert.equal(createHash('sha256').update(readFileSync(join(root, 'build', filename))).digest('hex'), expected);
  }
  execFileSync(process.execPath, [cli, 'unpack', join(root, 'build', 'de-huishouding.zip'), bundle], { stdio: 'pipe' });
  assert.equal(existsSync(join(bundle, '.env')), false);
  assert.equal(existsSync(join(bundle, '.git')), false);
  assert.equal(existsSync(join(bundle, '.env.example')), true);
  assert.equal(existsSync(join(bundle, 'dist', 'index.js')), true);
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [join(bundle, 'dist', 'index.js')],
    cwd: work,
    env: { TWINQ_USERNAME: '', TWINQ_PASSWORD: '', TWINQ_BASE_URL: 'https://portal.invalid' },
    stderr: 'pipe',
  });
  await client.connect(transport);
  assert.equal((await client.listTools()).tools.length, 12);
  const result = await client.callTool({ name: 'list_pages', arguments: {} });
  assert.equal(result.isError, true);
  assert.match(result.content[0].text, /TWINQ_PASSWORD/);
  await client.close();

  // Run inside the extracted package so dependency resolution cannot use the checkout.
  writeFileSync(join(bundle, 'sample.pdf'), samplePdf());
  writeFileSync(join(bundle, 'check.mjs'), `
    import assert from 'node:assert/strict';
    import { readFileSync } from 'node:fs';
    import { pdfToText } from './dist/pdf.js';
    assert.match(await pdfToText(readFileSync(new URL('./sample.pdf', import.meta.url))), /Portal package check/);
  `);
  execFileSync(process.execPath, [join(bundle, 'check.mjs')], { cwd: work, stdio: 'pipe' });
  console.log('Bundle passed: checksums, no .env, standalone MCP handshake and PDF extraction.');
} finally {
  await client.close();
  rmSync(work, { recursive: true, force: true });
}
