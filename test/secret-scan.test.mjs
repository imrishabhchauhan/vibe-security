import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { findSecrets } from '../skills/vibe-security/scripts/secret-scan.mjs';
import { run } from './helpers/run.mjs';
import { reply, serve } from './helpers/servers.mjs';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'secret-scan-'));
after(() => fs.rmSync(dir, { recursive: true, force: true }));

// Made up, and joined here so that no scanner of a code host takes this file for a leak.
const letters = 'aB3dE5fG7hJ9kL2mN4pQ6rS8tU1vW3xY5zA7bC9';
const token = (claims) => ['eyJhbGciOiJIUzI1NiJ9', Buffer.from(JSON.stringify(claims)).toString('base64url'), letters].join('.');
const KEYS = {
  stripe: ['sk', 'live', letters.slice(0, 24)].join('_'),
  supabase: ['sb', 'secret', letters.slice(0, 31)].join('_'),
  service: token({ iss: 'supabase', role: 'service_role' }),
  aws: `AKIA${'QWERTYUIOPASDFGH'}`,
  ai: ['sk', 'ant', 'api03', letters].join('-'),
  database: `postgres://app:${letters.slice(0, 12)}@db.shop.test:5432/app`,
  pem: `-----BEGIN ${'PRIVATE KEY'}-----\n${letters}${letters}\n-----END PRIVATE KEY-----`,
};
const PUBLIC = [
  ['sb', 'publishable', letters.slice(0, 31)].join('_'),
  ['pk', 'live', letters.slice(0, 24)].join('_'),
  token({ iss: 'supabase', role: 'anon' }),
];

test('each kind of secret is found, and only its first letters are shown', () => {
  for (const [name, value] of Object.entries(KEYS)) {
    const found = findSecrets(`const a = "${value}";`).filter((x) => x.level === 'SECRET');
    assert.equal(found.length, 1, name);
    assert.ok(!found[0].shown.includes(value.slice(30, 42) || value.slice(-12)), name);
  }
});

test('keys made to be public, examples and words are not reported', () => {
  for (const value of PUBLIC)
    assert.deepEqual(
      findSecrets(value).map((x) => x.level),
      ['public'],
    );
  const calm = [
    'AKIAIOSFODNN7EXAMPLE',
    `sk_live_${'x'.repeat(24)}`,
    'postgres://user:password@localhost:5432/db',
    'postgres://app:${PASSWORD}@db.test/app',
    'task-management-of-the-secret-garden',
    'NEXT_PUBLIC_SITE_URL',
  ];
  for (const text of calm) assert.deepEqual(findSecrets(text), [], text);
  assert.equal(findSecrets('NEXT_PUBLIC_SERVICE_ROLE_KEY')[0].level, 'CHECK');
});

test('a folder: exit 1 with the place, 0 when it is clean, 2 when there was nothing to read', async () => {
  const folder = path.join(dir, 'build');
  fs.mkdirSync(path.join(folder, 'chunks'), { recursive: true });
  assert.equal((await run('secret-scan.mjs', [folder])).code, 2, 'empty folder');
  fs.writeFileSync(path.join(folder, 'chunks', 'main.js'), `a("${PUBLIC[0]}")`);
  const clean = await run('secret-scan.mjs', [folder]);
  assert.equal(clean.code, 0, clean.all);
  assert.match(clean.stdout, /1 files read, 0 found, 1 keys that are made to be public/);
  fs.writeFileSync(path.join(folder, 'chunks', 'page.js'), `b("${KEYS.service}")`);
  const bad = await run('secret-scan.mjs', [folder]);
  assert.equal(bad.code, 1);
  assert.match(bad.stdout, /service_role.*page\.js/);
  assert.ok(!bad.all.includes(KEYS.service.slice(-20)));
});

test('a key that was removed later is found in the git history, with its first commit', async () => {
  const repo = path.join(dir, 'repo');
  fs.mkdirSync(repo);
  const git = (...args) =>
    spawnSync('git', ['-C', repo, '-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', ...args], {
      encoding: 'utf8',
    });
  git('init', '-q');
  const commit = (name, text) => {
    fs.writeFileSync(path.join(repo, name), text);
    git('add', name);
    assert.equal(git('commit', '-q', '-m', 'x').status, 0);
  };
  commit('a.txt', 'hello');
  assert.equal((await run('secret-scan.mjs', ['--git', repo])).code, 0);
  commit('config.js', `key = "${KEYS.stripe}"\n${KEYS.pem}\n`);
  commit('config.js', 'key = process.env.KEY');
  const r = await run('secret-scan.mjs', ['--git', repo]);
  assert.equal(r.code, 1, r.all);
  assert.equal(r.stdout.match(/config\.js/g).length, 2, r.stdout);
  assert.equal((await run('secret-scan.mjs', [repo])).code, 0, 'the files of today are clean');

  // Built files and history in one run: a folder next to --git must not be dropped without a word.
  fs.mkdirSync(path.join(repo, 'dist'));
  fs.writeFileSync(path.join(repo, 'dist', 'app.js'), `k="${KEYS.supabase}"`);
  const both = await run('secret-scan.mjs', [path.join(repo, 'dist'), '--git']);
  assert.match(both.stdout, /Supabase secret key.*app\.js/);
  assert.match(both.stdout, /Stripe secret key.*config\.js/);
  assert.match(both.stdout, /3 commits and 1 files read/);
  // The repository itself next to --git means its history: local settings files are not built files.
  fs.writeFileSync(path.join(repo, '.env.local'), `KEY=${KEYS.ai}`);
  assert.doesNotMatch((await run('secret-scan.mjs', ['--git', repo])).stdout, /AI provider/);
});

test('a site: its own scripts are read, scripts of others are not', async () => {
  let asked = 0;
  const other = await serve((req, res) => {
    asked++;
    reply(res, 200, KEYS.stripe);
  });
  const site = await serve((req, res) => {
    if (req.url === '/') return reply(res, 200, `<script src="/app.js"></script><script src="${other.url}/x.js"></script>`);
    if (req.url === '/app.js') return reply(res, 200, `k="${KEYS.supabase}"`);
    return reply(res, 404);
  });
  const r = await run('secret-scan.mjs', ['--url', `${site.url}/`]);
  await Promise.all([site.stop(), other.stop()]);
  assert.equal(r.code, 1, r.all);
  assert.match(r.stdout, /Supabase secret key.*\/app\.js/);
  assert.equal(asked, 0);
});
