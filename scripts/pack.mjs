// Builds a Claude Desktop extension and a ZIP for local ChatGPT / other MCP clients.
// Stages only what the extension needs at runtime (compiled code + production
// dependencies) so no local files such as .env can end up in the bundle.
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const stage = join(root, 'build', 'bundle');
const out = join(root, 'build', 'de-huishouding.mcpb');
const sh = (cmd, args, cwd = root) => execFileSync(cmd, args, { cwd, stdio: 'inherit', shell: process.platform === 'win32' });

rmSync(join(root, 'build'), { recursive: true, force: true });
rmSync(join(root, 'dist'), { recursive: true, force: true });
mkdirSync(stage, { recursive: true });

sh('npx', ['tsc']);

const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const manifest = JSON.parse(readFileSync(join(root, 'manifest.json'), 'utf8'));
manifest.version = pkg.version;
writeFileSync(join(stage, 'manifest.json'), JSON.stringify(manifest, null, 2));
// MCPB excludes .env* by default. Include only the public template, never credentials.
writeFileSync(join(stage, '.mcpbignore'), '!/.env.example\n');

cpSync(join(root, 'dist'), join(stage, 'dist'), { recursive: true });
for (const f of ['package.json', 'package-lock.json', '.env.example', 'README.md', 'PRIVACY.md', 'HANDLEIDING.md', 'LICENSE']) {
  if (existsSync(join(root, f))) cpSync(join(root, f), join(stage, f));
}

// --ignore-scripts: nothing in the dependency tree needs an install step, and the
// bundle must not depend on the build machine.
sh('npm', ['ci', '--omit=dev', '--ignore-scripts', '--no-audit', '--no-fund'], stage);

// Trim files that are never loaded at runtime. The PDF library pulls in a native canvas
// module (one binary per platform) that is only needed to render pages as images; text
// extraction works without it, and leaving it out keeps the bundle cross-platform.
const nm = join(stage, 'node_modules');
for (const d of (existsSync(join(nm, '@napi-rs')) ? readdirSync(join(nm, '@napi-rs')) : []).filter((d) => d.startsWith('canvas-'))) {
  rmSync(join(nm, '@napi-rs', d), { recursive: true, force: true });
}
const prune = (dir) => {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) prune(p);
    else if (/\.(map|md|markdown|d\.ts|d\.cts|d\.mts|tsbuildinfo)$/i.test(name) && !/^(README|PRIVACY|HANDLEIDING)\.md$/.test(name)) rmSync(p);
  }
};
prune(nm);
rmSync(join(stage, 'package-lock.json'), { force: true });

sh('npx', ['mcpb', 'validate', join(stage, 'manifest.json')]);
sh('npx', ['mcpb', 'pack', stage, out]);
// MCPB is a ZIP archive. The same payload also works with a separately installed Node
// runtime; use .zip so ChatGPT users can extract it with their normal archive tool.
const zip = join(root, 'build', 'de-huishouding.zip');
cpSync(out, zip);
const sums = [out, zip].map((file) => `${createHash('sha256').update(readFileSync(file)).digest('hex')}  ${file.split(/[\\/]/).pop()}`);
writeFileSync(join(root, 'build', 'SHA256SUMS'), sums.join('\n') + '\n');
console.log(`\nBuilt ${out}\nBuilt ${zip}`);
