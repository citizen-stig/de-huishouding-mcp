import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadConfig } from '../dist/config.js';

test('passwords are preserved exactly while ordinary settings are trimmed', () => {
  process.env.TWINQ_USERNAME = ' owner ';
  process.env.TWINQ_BASE_URL = ' https://portal.example/ ';
  for (const password of [' leading and trailing ', '   ', 'tabs\t', 'é $ # "', '${valid-password}']) {
    process.env.TWINQ_PASSWORD = password;
    const cfg = loadConfig();
    assert.equal(cfg.password, password);
    assert.equal(cfg.username, 'owner');
    assert.equal(cfg.baseUrl, 'https://portal.example');
    assert.equal(cfg.problem, undefined);
  }
});

test('missing extension settings still produce actionable configuration errors', () => {
  process.env.TWINQ_PASSWORD = '${user_config.password}';
  assert.match(loadConfig().problem, /TWINQ_PASSWORD/);
});

test('portal configuration requires one HTTPS origin', () => {
  process.env.TWINQ_PASSWORD = 'dummy';
  for (const base of ['http://portal.example', 'https://user:pass@portal.example', 'https://portal.example/path', 'https://portal.example?x=1']) {
    process.env.TWINQ_BASE_URL = base;
    assert.match(loadConfig().problem, /HTTPS origin/);
  }
});
