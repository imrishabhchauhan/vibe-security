#!/usr/bin/env node
// Sends the same request many times at the same moment and counts how often it worked.
import { excerpt, headersFromEnv, print, readText, request, runMain, table, usageError, wholeNumber } from './lib.mjs';

const USAGE = `Usage: node race.mjs <url> --allow-writes --header Cookie=USER_A [options]

  --times N          requests at the same moment, default 10
  --expect N         how many may work, default 1 (one coupon, one payout, one last seat)
  --method M         default POST
  --body FILE        the body ("-" reads it from the input). --type TYPE, default application/json
  --header H=NAME    header H, value from environment variable NAME (repeatable)
  --success TEXT     counts only answers with this text. Needed when a refusal also answers 200
  --check URL        a GET on the same site that shows the result, such as the balance, before and after. The answers can look right when the data is wrong
  --allow-writes     needed always: this really does the action. Test account and test data only: nothing is put back
  --timeout MS       default 30000
All connections are opened first, then every request leaves at once. One clear run does not prove much: use a new coupon and run it
a few times, against a build like the one in production, on more than one server if you have more than one.
Exit code: 0 not more than expected, 1 it worked too often, 2 could not tell.`;

export async function sendTogether(url, options, times) {
  let open = 0,
    go;
  const all = new Promise((resolve) => {
    go = resolve;
  });
  const patience = setTimeout(() => go(), 5000); // a server that takes fewer connections must not hold the rest for ever
  const hold = () => {
    if (++open === times) go();
    return all;
  };
  const answers = await Promise.all(Array.from({ length: times }, () => request(url, { ...options, hold })));
  clearTimeout(patience);
  return { answers, together: open === times };
}

export function judge(answers, { expect, success }) {
  const worked = answers.filter((r) => !r.error && r.status >= 200 && r.status < 300 && (!success || r.body.includes(success))).length;
  if (worked > expect) return { level: 'OPEN', worked };
  return { level: worked === expect ? 'clear' : 'NOT TESTED', worked };
}

runMain(
  import.meta.url,
  USAGE,
  {
    times: { type: 'string', default: '10' },
    expect: { type: 'string', default: '1' },
    method: { type: 'string', default: 'POST' },
    body: { type: 'string' },
    type: { type: 'string', default: 'application/json' },
    header: { type: 'string', multiple: true },
    success: { type: 'string' },
    check: { type: 'string' },
    'allow-writes': { type: 'boolean' },
    timeout: { type: 'string', default: '30000' },
  },
  async (values, urls) => {
    if (urls.length !== 1 || !/^https?:\/\//.test(urls[0])) throw usageError('give one URL that starts with http:// or https://');
    if (!values['allow-writes'])
      throw usageError('this really does the action many times. Add --allow-writes for a test account with test data');
    if (values.check && new URL(values.check, urls[0]).origin !== new URL(urls[0]).origin)
      throw usageError('--check must be on the same site, because it gets the same login');
    const times = wholeNumber(values.times, '--times', 2),
      expect = wholeNumber(values.expect, '--expect', 1),
      timeout = wholeNumber(values.timeout, '--timeout', 1),
      headers = headersFromEnv(values.header),
      body = values.body ? readText(values.body) : undefined;
    if (times <= expect) throw usageError('--times must be larger than --expect');
    const look = async () => {
      if (!values.check) return null;
      const r = await request(new URL(values.check, urls[0]), { headers, timeout });
      return r.error ?? `${r.status} ${excerpt(r.body)}`;
    };
    const before = await look();
    const options = {
      method: values.method.toUpperCase(),
      body,
      timeout,
      headers: { ...(body ? { 'content-type': values.type } : {}), ...headers },
    };
    const { answers, together } = await sendTogether(urls[0], options, times);
    const after = await look();
    const groups = new Map();
    for (const r of answers) {
      const key = r.error ? `error ${r.error}` : `${r.status} ${excerpt(r.body, 100)}`;
      groups.set(key, (groups.get(key) ?? 0) + 1);
    }
    print(table([['times', 'answer'], ...[...groups].map(([key, n]) => [n, key])]));
    if (values.check) print(`\nbefore: ${before}\nafter:  ${after}`);
    const { level, worked } = judge(answers, { expect, success: values.success });
    print(
      `\n${level}: it worked ${worked} times, ${expect} expected.${together ? '' : ' Not all connections were open at the same moment.'}`,
    );
    if (level === 'OPEN') print('If a refusal here also answers 2xx, name the text of a real success with --success and run again.');
    if (level === 'NOT TESTED')
      print('It worked less often than expected, so the race was not really tried. Check the login, the body and the test data.');
    return level === 'OPEN' ? 1 : level === 'clear' ? 0 : 2;
  },
);
