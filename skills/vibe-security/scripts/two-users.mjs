#!/usr/bin/env node
// Sends the requests of user A again as user B and signed out, and looks at what really happened.
import { excerpt, headersFromEnv, print, readText, request, runMain, table, usageError, wholeNumber } from './lib.mjs';

const USAGE = `Usage: node two-users.mjs requests.json --base https://test.example.com --user-a Cookie=USER_A --user-b Cookie=USER_B [options]

  requests.json      a list of requests for things that belong to user A:
    [ { "name": "read a note",   "url": "/api/notes/1", "own": "text that only A's note holds" },
      { "name": "rename a note", "method": "PATCH", "url": "/api/notes/1", "body": { "title": "changed" }, "check": "/api/notes/1" },
      { "name": "delete a note", "method": "DELETE", "url": "/api/notes/2", "check": "/api/notes/2" } ]
    own    a read counts as open when this text is in the answer. Without it only equal answers are found
    check  a GET that shows, as user A, if a write changed something. Every write needs one
    headers  extra headers of one request, for example { "origin": "https://test.example.com" }
  --base URL         every request goes to this address and nowhere else, because the logins are in it
  --user-a H=NAME    header H of user A, value from environment variable NAME (repeatable), for example Authorization=USER_A_BEARER
  --user-b H=NAME    the same for user B: another customer or team, not a colleague of A
  --all H=NAME       a header that everybody sends, also signed out, for example apikey=PUBLIC_KEY (repeatable)
  --allow-writes     needed for every method other than GET. Use test accounts and test data: nothing is put back
  --timeout MS       default 30000
  --json
Status codes do not decide. Many systems answer 200 or 204 to a write that changed nothing, and some change the row and answer an
error. A write is judged by reading the thing again as user A. At the end A sends each request too: if it does not work for A,
the refusal of B proves nothing. Put a delete last, or on its own object.
OPEN = the other person got it or changed it. Exit code: 0 closed, 1 OPEN, 2 CHECK or NOT TESTED.`;

const ok = (r) => !r.error && r.status >= 200 && r.status < 300;
const state = (r) => (r.error ? `error ${r.error}` : `${r.status} ${r.hash}`);

/** Judges a read: what user A sees, and what the other person sees. */
export function judgeRead(a, other, own) {
  if (a.error || !ok(a)) return { level: 'NOT TESTED', note: `user A gets ${a.error ?? `status ${a.status}`}` };
  if (own && !a.body.includes(own)) return { level: 'NOT TESTED', note: 'the "own" text is not in the answer of user A' };
  if (other.error || other.status === 429 || other.status >= 500)
    return { level: 'NOT TESTED', note: other.error ?? `status ${other.status}` };
  if (own)
    return other.body.includes(own) ? { level: 'OPEN', note: `reads it (${other.status})` } : { level: 'closed', note: `${other.status}` };
  if (!ok(other)) return { level: 'closed', note: `${other.status}` };
  if (other.hash === a.hash && a.body.length) return { level: 'OPEN', note: 'gets the same answer as user A' };
  if (/^\s*(\[\s*\]|\{\s*\}|null)?\s*$/.test(other.body.toString())) return { level: 'closed', note: `${other.status}, empty` };
  return { level: 'CHECK', note: `gets another answer (${other.status}). Add "own" to be sure` };
}

/** Judges a write by the state that user A reads before and after it. */
export function judgeWrite(before, after, other) {
  if (before.error || before.status >= 500) return { level: 'NOT TESTED', note: `"check" gives ${before.error ?? before.status}` };
  if (after.error || after.status >= 500 || after.status === 429)
    return { level: 'NOT TESTED', note: `"check" after it gives ${after.error ?? after.status}` };
  if (state(before) !== state(after)) return { level: 'OPEN', note: `changed it (answer ${other.error ?? other.status})` };
  if (other.error || other.status === 429 || other.status >= 500)
    return { level: 'NOT TESTED', note: `${other.error ?? `status ${other.status}`}, nothing changed` };
  return { level: 'closed', note: `${other.status}, nothing changed` };
}

export async function tryRequest(spec, { base, users, shared, timeout }) {
  const at = (path) => new URL(path, base).href;
  const isRead = spec.method === 'GET';
  const body = spec.body === undefined ? undefined : typeof spec.body === 'string' ? spec.body : JSON.stringify(spec.body);
  const type = body === undefined || typeof spec.body === 'string' ? {} : { 'content-type': 'application/json' };
  const send = (who) =>
    request(at(spec.url), { method: spec.method, body, timeout, headers: { ...type, ...shared, ...spec.headers, ...users[who] } });
  const look = () => request(at(spec.check), { timeout, headers: { ...shared, ...users.a } });
  const result = { name: spec.name };
  if (isRead) {
    const a = await send('a');
    for (const who of ['b', 'out']) result[who] = judgeRead(a, await send(who), spec.own);
    return result;
  }
  let before = await look();
  // A list that changes by itself (a time, a counter) would make every write look like a hole.
  const again = await look();
  if (state(before) !== state(again)) {
    const note = '"check" changes by itself. Give an address that shows only this thing';
    return { ...result, b: { level: 'NOT TESTED', note }, out: { level: 'NOT TESTED', note } };
  }
  // Signed out goes first. The same write a second time changes nothing, so after an open one the next person cannot be judged.
  for (const who of ['out', 'b']) {
    const answer = await send(who);
    const after = await look();
    result[who] = judgeWrite(before, after, answer);
    before = after;
    if (result[who].level !== 'OPEN') continue;
    if (who === 'out') result.b = { level: 'OPEN', note: 'not tried by itself: nobody even needs a login' };
    return result;
  }
  const control = await send('a');
  const after = await look();
  if (state(before) === state(after)) {
    const note = `it does nothing for user A either (${control.error ?? control.status}: ${excerpt(control.body, 60)})`;
    for (const who of ['b', 'out']) result[who] = { level: 'NOT TESTED', note };
  }
  return result;
}

export function readSpecs(text, base) {
  let list;
  try {
    list = JSON.parse(text);
  } catch (error) {
    throw new Error(`the requests file is not valid JSON: ${error.message}`);
  }
  if (!Array.isArray(list) || !list.length) throw new Error('the requests file must hold a list with at least one request');
  return list.map((item, i) => {
    const spec = { ...item, method: (item.method ?? 'GET').toUpperCase(), name: item.name ?? `${item.method ?? 'GET'} ${item.url}` };
    for (const path of [spec.url, spec.check].filter((x) => x !== undefined)) {
      if (typeof path !== 'string' || new URL(path, base).origin !== new URL(base).origin)
        throw new Error(`request ${i + 1}: "${path}" leaves ${new URL(base).origin}. Use paths such as /api/notes/1`);
    }
    if (!spec.url) throw new Error(`request ${i + 1} has no "url"`);
    if (spec.method !== 'GET' && !spec.check)
      throw new Error(`request ${i + 1} (${spec.name}) writes, so it needs "check": a GET that shows the thing to user A`);
    return spec;
  });
}

const names = { type: 'string', multiple: true };
runMain(
  import.meta.url,
  USAGE,
  {
    base: { type: 'string' },
    'user-a': names,
    'user-b': names,
    all: names,
    'allow-writes': { type: 'boolean' },
    timeout: { type: 'string', default: '30000' },
    json: { type: 'boolean' },
  },
  async (values, files) => {
    if (files.length !== 1 || !values.base || !values['user-a'] || !values['user-b'])
      throw usageError('give one requests file, --base, --user-a and --user-b');
    if (!/^https?:\/\//.test(values.base)) throw usageError('--base must start with http:// or https://');
    const specs = readSpecs(readText(files[0]), values.base);
    const users = { a: headersFromEnv(values['user-a']), b: headersFromEnv(values['user-b']), out: {} };
    if (JSON.stringify(users.a) === JSON.stringify(users.b))
      throw new Error('user A and user B have the same header values. Use two different logins');
    const context = { base: values.base, users, shared: headersFromEnv(values.all), timeout: wholeNumber(values.timeout, '--timeout', 1) };
    const results = [];
    for (const spec of specs) {
      const skip = { level: 'NOT TESTED', note: 'a write: add --allow-writes (test data only)' };
      if (spec.method !== 'GET' && !values['allow-writes']) results.push({ name: spec.name, b: skip, out: skip });
      else results.push(await tryRequest(spec, context));
    }
    const levels = results.flatMap((r) => [r.b.level, r.out.level]);
    const count = (level) => levels.filter((x) => x === level).length;
    if (values.json) print(JSON.stringify(results, null, 2));
    else {
      const cell = (x) => `${x.level}: ${x.note}`;
      print(table([['request', 'as user B', 'signed out'], ...results.map((r) => [r.name, cell(r.b), cell(r.out)])]));
      print(`\n${count('OPEN')} open, ${count('closed')} closed, ${count('CHECK')} to check, ${count('NOT TESTED')} not tested.`);
    }
    return count('OPEN') ? 1 : count('CHECK') || count('NOT TESTED') ? 2 : 0;
  },
);
