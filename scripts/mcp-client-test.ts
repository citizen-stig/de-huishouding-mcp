// Drives the built server over stdio the way an MCP client would.
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const transport = new StdioClientTransport({ command: 'node', args: [process.env.MCP_SERVER ?? 'dist/index.js'], stderr: 'inherit' });
const client = new Client({ name: 'test', version: '0.0.0' });
await client.connect(transport);

const tools = await client.listTools();
console.log('tools:', tools.tools.map((t) => t.name).join(', '));

const show = (r: any, n = 800) => console.log(String(r.content?.[0]?.text ?? JSON.stringify(r)).slice(0, n), '\n---');

show(await client.callTool({ name: 'list_pages', arguments: {} }), 300);
show(await client.callTool({ name: 'list_documents', arguments: {} }), 500);
show(await client.callTool({ name: 'get_document', arguments: { doc_id: '107874800', max_chars: 400 } }), 700);
show(await client.callTool({ name: 'get_page', arguments: { page: 'Eigenaarsregister' } }), 900);
show(await client.callTool({ name: 'get_page', arguments: { page: 'does not exist' } }), 300);
show(await client.callTool({ name: 'get_balance_sheet', arguments: {} }), 900);
const shot: any = await client.callTool({ name: 'screenshot', arguments: { page: 'Mijn gegevens' } });
console.log('screenshot:', shot.content?.[0]?.type, shot.content?.[0]?.mimeType, (shot.content?.[0]?.data ?? '').length, 'b64 chars');

await client.close();
