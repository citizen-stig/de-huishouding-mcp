import { config as loadEnv } from 'dotenv';
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

export const DEFAULT_BASE_URL = 'https://dehuishouding.twinq.nl';

export interface Config {
  baseUrl: string;
  username: string;
  password: string;
  downloadDir: string;
  headless: boolean;
  version: string;
  /** Set when the server cannot log in; shown to the user instead of running a tool. */
  problem?: string;
}

/**
 * Reads a setting. Claude Desktop passes optional settings the user left empty as the
 * literal placeholder ("${user_config.x}"), so treat those as unset.
 */
function env(name: string, trim = true): string {
  const raw = process.env[name] ?? '';
  const v = trim ? raw.trim() : raw;
  // Only the extension's exact password placeholder is special. Other strings that
  // resemble interpolation syntax can still be valid passwords.
  if (name === 'TWINQ_PASSWORD') return v === '${user_config.password}' ? '' : v;
  return /^\$\{.*\}$/.test(v) ? '' : v;
}

export function loadConfig(): Config {
  // Developer convenience: a .env next to the project, then one in the working directory.
  loadEnv({ path: join(projectRoot, '.env'), quiet: true });
  loadEnv({ quiet: true });

  let version = '0.0.0';
  try {
    version = JSON.parse(readFileSync(join(projectRoot, 'package.json'), 'utf8')).version;
  } catch {
    // keep the placeholder
  }

  let baseUrl = (env('TWINQ_BASE_URL') || DEFAULT_BASE_URL).replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(baseUrl)) baseUrl = `https://${baseUrl}`;
  const username = env('TWINQ_USERNAME');
  const password = env('TWINQ_PASSWORD', false);

  const missing = [!username && 'username', !password && 'password'].filter(Boolean);
  let problem: string | undefined;
  if (missing.length) {
    problem =
      `The portal ${missing.join(' and ')} ${missing.length > 1 ? 'have' : 'has'} not been filled in. ` +
      'Set TWINQ_USERNAME and TWINQ_PASSWORD in your MCP server settings or .env file, then restart the server. ' +
      'For the Claude Desktop extension, use Settings > Extensions > de HuisHouding > Configure.';
  } else {
    try {
      const url = new URL(baseUrl);
      if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash || url.pathname !== '/') {
        throw new Error('Expected an HTTPS origin');
      }
      baseUrl = url.origin;
    } catch {
      problem = `The portal address must be an HTTPS origin without a path, query or embedded credentials, for example ${DEFAULT_BASE_URL}.`;
    }
  }

  return {
    baseUrl,
    username,
    password,
    downloadDir: env('TWINQ_DOWNLOAD_DIR') || join(homedir(), 'Downloads', 'de HuisHouding'),
    headless: env('TWINQ_HEADLESS') !== 'false',
    version,
    problem,
  };
}
