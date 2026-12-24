import assert from 'node:assert/strict';
import { test } from 'node:test';
import { run } from './helpers/run.mjs';
import { reply, serve } from './helpers/servers.mjs';

const wait = (time) => new Promise((resolve) => setTimeout(resolve, time));

/** A coupon that works once. `kind` is how the server decides it. */
async function couponServer(kind) {
  let used = false,
    credits = 0,
    sent = null;
  return serve(async (req, res, body) => {
    if (req.method === 'GET') return reply(res, 200, { credits });
    sent = body;
    if (req.headers.cookie !== 'sid=aaaaaaaa1' || sent !== '{"code":"ONCE"}') return reply(res, 401, 'no');
    const free = !used;
    if (kind === 'read, wait, write') await wait(30);
    if (!free) return reply(res, kind === 'says 200' ? 200 : 409, { error: 'used' });
    used = true;
    credits += 100;
    return reply(res, 200, { added: 100 });
  });
}
async function race(kind, args = [], env = { USER_A: 'sid=aaaaaaaa1' }) {
  const server = await couponServer(kind);
  try {
    return await run('race.mjs', [`${server.url}/redeem`, '--header', 'Cookie=USER_A', '--body', '-', '--check', '/credits', ...args], {
      env,
      input: '{"code":"ONCE"}',
    });
  } finally {
    await server.stop();
  }
}

test('a coupon that is checked first and marked later works many times', async () => {
  const r = await race('read, wait, write', ['--allow-writes']);
  assert.equal(r.code, 1, r.all);
  assert.match(r.stdout, /OPEN: it worked 10 times/);
  assert.match(r.stdout, /before: 200 \{"credits":0\}\nafter: {2}200 \{"credits":1000\}/);
});

test('a coupon that is claimed in one step is clear', async () => {
  const r = await race('one step', ['--allow-writes']);
  assert.equal(r.code, 0, r.all);
  assert.match(r.stdout, /clear: it worked 1 times/);
});

test('a refusal that answers 200 needs --success', async () => {
  assert.equal((await race('says 200', ['--allow-writes'])).code, 1);
  assert.equal((await race('says 200', ['--allow-writes', '--success', 'added'])).code, 0);
});

test('a race that never worked is not a pass, and nothing is sent without --allow-writes', async () => {
  const r = await race('one step', ['--allow-writes'], { USER_A: 'sid=ended-login' });
  assert.equal(r.code, 2);
  assert.match(r.stdout, /NOT TESTED/);
  const refused = await race('one step');
  assert.equal(refused.code, 2);
  assert.match(refused.stderr, /--allow-writes/);
});

test('the login does not go to another site', async () => {
  const r = await race('one step', ['--allow-writes', '--check', 'https://elsewhere.example/credits']);
  assert.match(r.stderr, /same site/);
});
