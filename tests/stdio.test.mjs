import assert from 'node:assert/strict';
import { test } from 'node:test';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

test('stdio works from another directory and missing credentials do not prevent discovery', async () => {
  const client = new Client({ name: 'offline-test', version: '1' });
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [fileURLToPath(new URL('../dist/index.js', import.meta.url))],
    cwd: tmpdir(),
    env: { TWINQ_USERNAME: '', TWINQ_PASSWORD: '', TWINQ_BASE_URL: 'https://portal.invalid' },
    stderr: 'pipe',
  });
  try {
    await client.connect(transport);
    const { tools } = await client.listTools();
    assert.equal(tools.length, 12);
    assert.equal(tools.find((tool) => tool.name === 'get_document').annotations.readOnlyHint, true);
    const result = await client.callTool({ name: 'list_pages', arguments: {} });
    assert.equal(result.isError, true);
    assert.match(result.content[0].text, /TWINQ_USERNAME.*TWINQ_PASSWORD/);
  } finally {
    await client.close();
  }
});
