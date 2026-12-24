import assert from 'node:assert/strict';
import { test } from 'node:test';
import { run } from './helpers/run.mjs';
import { reply, serve } from './helpers/servers.mjs';

const SAFE = {
  'content-type': 'text/html',
  'content-security-policy': "default-src 'self'; script-src 'self' 'nonce-abc' 'unsafe-inline'; frame-ancestors 'none'",
  'x-content-type-options': 'nosniff',
  'set-cookie': ['session=abc12345; Path=/; HttpOnly; Secure; SameSite=Lax', 'theme=dark'],
};
/** `answer(path, req)` returns [status, body, headers] or null for "not found". */
async function check(answer, args = [], env = {}) {
  const server = await serve((req, res) => {
    const [status, body, headers] = answer(req.url, req) ?? [404, 'not found', {}];
    reply(res, status, body, headers);
  });
  const r = await run('site-check.mjs', [`${server.url}/`, '--json', ...args], { env });
  await server.stop();
  return { ...r, found: r.stdout ? JSON.parse(r.stdout) : [] };
}
const what = (r, level) => r.found.filter((x) => x.level === level).map((x) => `${x.where} ${x.what}`);

test('a safe site is clear', async () => {
  const r = await check((path) => (path === '/' ? [200, '<p>hello', SAFE] : null));
  assert.deepEqual([r.found, r.code], [[], 0], r.all);
});

test('a site that answers 200 to every address has no open files', async () => {
  const r = await check(() => [200, '<html>app</html>', SAFE]);
  assert.deepEqual([r.found, r.code], [[], 0]);
});

test('files left on the server are open', async () => {
  const files = { '/': '<p>hello', '/.env': 'DB_PASSWORD=hunter2hunter2\n', '/.git/HEAD': 'ref: refs/heads/main\n' };
  const r = await check((path) => (files[path] ? [200, files[path], SAFE] : null));
  assert.deepEqual(
    [
      what(r, 'OPEN')
        .map((x) => x.split(' ')[0])
        .sort(),
      r.code,
    ],
    [['/.env', '/.git/HEAD'], 1],
  );
  assert.doesNotMatch(r.all, /hunter2/);
});

test('an address that repeats every origin with cookies is open', async () => {
  const echo = (path, req) => [
    200,
    'x',
    {
      ...SAFE,
      ...(path === '/api/me' && req.headers.origin
        ? { 'access-control-allow-origin': req.headers.origin, 'access-control-allow-credentials': 'true' }
        : {}),
    },
  ];
  assert.equal((await check(echo)).code, 0);
  const r = await check(echo, ['--api', '/api/me']);
  assert.match(what(r, 'OPEN')[0], /^\/api\/me .*any site can read this as the signed-in visitor/);
  const list = (path, req) => [
    200,
    'x',
    {
      ...SAFE,
      ...(req.headers.origin?.startsWith('https://127.0.0.1')
        ? { 'access-control-allow-origin': req.headers.origin, 'access-control-allow-credentials': 'true' }
        : {}),
    },
  ];
  assert.equal((await check(list)).code, 1, 'a rule that only looks at the start of the name');
});

test('weak cookies, no policy, public source maps: to check', async () => {
  const files = {
    '/': [
      200,
      '<script src="/app.js"></script>',
      { 'content-type': 'text/html', 'set-cookie': ['sid=abc12345; Domain=.example.com; SameSite=None', 'csrf_token=1'] },
    ],
    '/app.js': [200, 'a()\n//# sourceMappingURL=app.js.map', {}],
    '/app.js.map': [200, '{"sources":["a.ts"]}', {}],
  };
  const r = await check((path) => files[path]);
  const all = what(r, 'CHECK').join('\n');
  for (const part of [
    'HttpOnly',
    'SameSite=None',
    'every subdomain of example.com',
    'in a frame',
    'no Content-Security-Policy',
    'nosniff',
    '1 source maps',
  ])
    assert.ok(all.includes(part), part);
  assert.doesNotMatch(all, /csrf_token/);
  assert.equal(r.code, 2);
});

test('no answer, a redirect and an error page are not a pass', async () => {
  assert.equal((await run('site-check.mjs', ['http://127.0.0.1:1/'])).code, 2);
  assert.match((await check(() => [302, '', { location: '/login' }])).stderr, /moves to \/login/);
  assert.equal((await check(() => [500, 'error', {}])).code, 2);
});
