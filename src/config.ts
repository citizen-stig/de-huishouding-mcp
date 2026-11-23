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
function env(name: string): string {
  const v = (process.env[name] ?? '').trim();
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
  const password = env('TWINQ_PASSWORD');

  const missing = [!username && 'username', !password && 'password'].filter(Boolean);
  let problem: string | undefined;
  if (missing.length) {
    problem =
      `The portal ${missing.join(' and ')} ${missing.length > 1 ? 'have' : 'has'} not been filled in. ` +
      'In Claude Desktop, open Settings > Extensions > de HuisHouding > Configure, enter the login details ' +
      'you use on the portal website and save.';
  } else {
    try {
      new URL(baseUrl);
    } catch {
      problem = `The portal address "${baseUrl}" is not a valid web address. It should look like ${DEFAULT_BASE_URL}.`;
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
