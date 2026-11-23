import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { chromium, type Browser } from 'playwright-core';
import { PortalError } from './errors.js';

type InstallState = 'idle' | 'running' | 'done' | 'failed';
let install: InstallState = 'idle';

/**
 * Downloads Playwright's Chromium in the background. Used only when the computer has
 * neither Chrome nor Edge. Runs with the same Node runtime as the server (Claude
 * Desktop's built-in one needs ELECTRON_RUN_AS_NODE).
 */
function startBrowserDownload(headless: boolean): void {
  if (install === 'running' || install === 'done') return;
  install = 'running';
  try {
    const require = createRequire(import.meta.url);
    const cli = join(dirname(require.resolve('playwright-core/package.json')), 'cli.js');
    const child = spawn(process.execPath, [cli, 'install', 'chromium', ...(headless ? ['--only-shell'] : [])], {
      env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
      stdio: 'ignore',
      windowsHide: true,
    });
    child.on('error', () => (install = 'failed'));
    child.on('exit', (code) => (install = code === 0 ? 'done' : 'failed'));
  } catch {
    install = 'failed';
  }
}

/**
 * Starts a browser: Playwright's own Chromium if present, otherwise the user's Chrome or
 * Edge. If none exists, a one-time download starts and the user is asked to retry.
 */
export async function launchBrowser(headless: boolean): Promise<Browser> {
  const custom = process.env.TWINQ_BROWSER_PATH;
  const attempts: { executablePath?: string; channel?: string }[] = [
    ...(custom ? [{ executablePath: custom }] : []),
    // Skip Playwright's own Chromium while it is still being downloaded: a half-unpacked browser crashes.
    ...(install === 'running' ? [] : [{}]),
    { channel: 'chrome' },
    { channel: 'msedge' },
  ];
  let last = '';
  for (const a of attempts) {
    try {
      return await chromium.launch({ headless, ...a });
    } catch (e) {
      last = e instanceof Error ? e.message : String(e);
    }
  }

  if (install === 'failed') {
    throw new PortalError(
      'No usable web browser was found and downloading one failed. Install Google Chrome (https://www.google.com/chrome/) and try again.',
      last,
    );
  }
  startBrowserDownload(headless);
  throw new PortalError(
    'Neither Google Chrome nor Microsoft Edge was found on this computer, so a browser is being downloaded in the background ' +
      '(one time, about 150 MB). Try again in a few minutes. Installing Google Chrome also solves this.',
  );
}
