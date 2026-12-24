import assert from 'node:assert/strict';
import { test } from 'node:test';
import { run } from './helpers/run.mjs';
import { reply, serve } from './helpers/servers.mjs';

const env = { USER_A: 'sid=aaaaaaaa1', USER_B: 'sid=bbbbbbbb2', PUBLIC_KEY: 'public-key-1' };
const flags = ['--user-a', 'Cookie=USER_A', '--user-b', 'Cookie=USER_B'];
const who = (req) => ({ 'sid=aaaaaaaa1': 'a', 'sid=bbbbbbbb2': 'b' })[req.headers.cookie] ?? null;

/** Notes of user A. `rule(user, method, id)` returns how the server treats a request that is not from A. */
async function notesServer(rule) {
  const notes = new Map([1, 2, 3].map((id) => [String(id), { id, text: `private-of-A-${id}` }]));
  const server = await serve((req, res, body) => {
    const id = req.url.split('/').pop();
    const user = who(req);
    const way = user === 'a' ? 'allow' : rule(user, req.method, id);
    if (way === 'deny') return reply(res, user ? 403 : 401, 'no');
    if (way === 'silent') return reply(res, 200, []); // what a database with row security answers
    if (way === 'broken') return reply(res, 500, 'error');
    if (req.method === 'GET') return notes.has(id) ? reply(res, 200, notes.get(id)) : reply(res, 404, 'gone');
    if (req.method === 'PATCH') Object.assign(notes.get(id), JSON.parse(body));
    if (req.method === 'DELETE') notes.delete(id);
    return way === 'late' ? reply(res, 403, 'no') : reply(res, 200, { ok: true });
  });
  return { ...server, notes };
}
const specs = JSON.stringify([
  { name: 'read', url: '/notes/1', own: 'private-of-A-1' },
  { name: 'rename', method: 'PATCH', url: '/notes/1', body: { text: 'changed' }, check: '/notes/1' },
  { name: 'delete', method: 'DELETE', url: '/notes/2', check: '/notes/2' },
]);
async function check(rule, input = specs, extra = ['--allow-writes']) {
  const server = await notesServer(rule);
  try {
    const r = await run('two-users.mjs', ['-', '--base', server.url, ...flags, '--json', ...extra], { env, input });
    return { ...r, notes: server.notes, list: r.stdout ? JSON.parse(r.stdout) : [] };
  } finally {
    await server.stop();
  }
}
const levels = (r, person) => r.list.map((x) => x[person].level);

test('closed: a refusal and a silent empty answer both count as closed', async () => {
  for (const way of ['deny', 'silent']) {
    const r = await check(() => way);
    assert.deepEqual([levels(r, 'b'), levels(r, 'out'), r.code], [['closed', 'closed', 'closed'], ['closed', 'closed', 'closed'], 0], way);
  }
});

test('open for the other user only', async () => {
  const r = await check((user) => (user ? 'allow' : 'deny'));
  assert.deepEqual([levels(r, 'b'), levels(r, 'out'), r.code], [['OPEN', 'OPEN', 'OPEN'], ['closed', 'closed', 'closed'], 1]);
});

test('open for everybody', async () => {
  const r = await check(() => 'allow');
  assert.deepEqual([levels(r, 'b'), levels(r, 'out'), r.code], [['OPEN', 'OPEN', 'OPEN'], ['OPEN', 'OPEN', 'OPEN'], 1]);
});

test('a write that answers 403 but changes the row is open', async () => {
  const r = await check((user, method) => (user && method === 'PATCH' ? 'late' : 'deny'));
  assert.equal(r.list[1].b.level, 'OPEN');
  assert.match(r.list[1].b.note, /403/);
});

test('an error of the server is not a refusal', async () => {
  const r = await check(() => 'broken');
  assert.deepEqual([levels(r, 'b'), r.code], [['NOT TESTED', 'NOT TESTED', 'NOT TESTED'], 2]);
});

test('a request that does nothing for user A proves nothing', async () => {
  const same = JSON.stringify([
    { name: 'no change', method: 'PATCH', url: '/notes/1', body: { text: 'private-of-A-1' }, check: '/notes/1' },
  ]);
  const r = await check(() => 'deny', same);
  assert.deepEqual([levels(r, 'b'), r.code], [['NOT TESTED'], 2]);
  const wrongText = JSON.stringify([{ name: 'read', url: '/notes/1', own: 'something else' }]);
  assert.equal((await check(() => 'deny', wrongText)).list[0].b.level, 'NOT TESTED');
});

test('without --allow-writes no write is sent', async () => {
  const r = await check(() => 'allow', specs, []);
  assert.deepEqual(levels(r, 'b'), ['OPEN', 'NOT TESTED', 'NOT TESTED']);
  assert.equal(r.notes.get('1').text, 'private-of-A-1');
  assert.ok(r.notes.has('2'));
});

test('the logins never leave the base address, and their values are not printed', async () => {
  const other = JSON.stringify([{ url: 'https://elsewhere.example/notes/1' }]);
  const r = await check(() => 'deny', other);
  assert.equal(r.code, 2);
  assert.match(r.stderr, /leaves http/);
  const all = await check(() => 'allow');
  assert.doesNotMatch(all.all, /aaaaaaaa1|bbbbbbbb2/);
});

test('wrong use is explained', async () => {
  assert.match((await check(() => 'deny', JSON.stringify([{ method: 'DELETE', url: '/notes/1' }]))).stderr, /needs "check"/);
  const same = await run('two-users.mjs', ['-', '--base', 'http://127.0.0.1:1', '--user-a', 'Cookie=USER_A', '--user-b', 'Cookie=USER_A'], {
    env,
    input: specs,
  });
  assert.match(same.stderr, /same header values/);
});
