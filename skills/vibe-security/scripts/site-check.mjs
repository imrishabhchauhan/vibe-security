#!/usr/bin/env node
// Looks at a running site from outside: https, cookies, other origins, frames, files that should not be there, and the DNS record
// that protects its name in email. GET requests and DNS questions only.
import { resolveTxt } from 'node:dns/promises';
import { isIP } from 'node:net';
import { headersFromEnv, print, request, runMain, table, usageError, wholeNumber } from './lib.mjs';

const USAGE = `Usage: node site-check.mjs <url> [--header Cookie=USER_A] [--api /api/me] [--timeout MS] [--json]

  --header H=NAME   header H, value from environment variable NAME. Sign in with a test account, so that the page with the session is checked
  --api PATH        an address that answers with personal data, for the check of other origins (repeatable)
Only for a site you own or may test. It sends about 20 GET requests and asks DNS for the
DMARC record, redirects are not followed, nothing is changed.
OPEN = proven from outside. CHECK = read it and decide. "clear" means only that none of these checks matched: rights are not
tested here (two-users.mjs does that).
Exit code: 0 clear, 1 OPEN, 2 CHECK or the site gave no answer.`;

const OTHER = 'https://another-site.example';

/** Files that end up on servers by accident. The content decides: many sites answer 200 to every address. */
const FILES = [
  ['/.env', /^\s*(?:export\s+)?[A-Z][A-Z0-9_]+\s*=/m],
  ['/.env.local', /^\s*(?:export\s+)?[A-Z][A-Z0-9_]+\s*=/m],
  ['/.env.production', /^\s*(?:export\s+)?[A-Z][A-Z0-9_]+\s*=/m],
  ['/.git/HEAD', /^(?:ref: refs\/|[0-9a-f]{40}\s*$)/],
  ['/.git/config', /^\s*\[core\]/m],
  ['/.DS_Store', /^\0\0\0\u0001Bud1/],
  ['/backup.sql', /\b(?:CREATE TABLE|INSERT INTO|PostgreSQL database dump)\b/],
  ['/dump.sql', /\b(?:CREATE TABLE|INSERT INTO|PostgreSQL database dump)\b/],
  ['/phpinfo.php', /<title>.*phpinfo\(\)/i],
  ['/server-status', /<title>Apache Status/i],
  ['/actuator/env', /"propertySources"/],
  ['/debug/pprof/', /\/debug\/pprof|<title>.*pprof/i],
];

export function judgeCookies(list = [], secure) {
  const found = [];
  for (const line of list) {
    const [name] = line.split('=');
    if (!/sess|sid|auth|token|jwt|login|remember/i.test(name) || /csrf|xsrf/i.test(name)) continue;
    const has = (flag) => new RegExp(`;\\s*${flag}\\b`, 'i').test(line);
    if (!has('httponly')) found.push(['CHECK', `cookie ${name} has no HttpOnly: a script on the page can read it`]);
    if (secure && !has('secure')) found.push(['CHECK', `cookie ${name} has no Secure: it also goes over plain http`]);
    if (/;\s*samesite=none/i.test(line))
      found.push(['CHECK', `cookie ${name} has SameSite=None: other sites can send requests with this login`]);
    const domain = /;\s*domain=\.?([^;\s]+)/i.exec(line)?.[1];
    if (domain)
      found.push(['CHECK', `cookie ${name} goes to every subdomain of ${domain}. Is each one yours, and none a page of a customer?`]);
  }
  return found;
}

export function judgeOrigin(headers, sent) {
  const allowed = headers['access-control-allow-origin'];
  if (allowed !== sent) return null;
  return headers['access-control-allow-credentials'] === 'true'
    ? ['OPEN', `answers "${sent}" with allow-origin and allow-credentials: any site can read this as the signed-in visitor`]
    : ['CHECK', `repeats the origin "${sent}": any site can read this answer (without cookies)`];
}

export function judgePolicy(headers) {
  const found = [];
  const policy = headers['content-security-policy'] ?? '';
  const frames = /frame-ancestors([^;]*)/i.exec(policy)?.[1];
  if (frames === undefined && !headers['x-frame-options'])
    found.push(['CHECK', 'any site can show this page in a frame (no frame-ancestors, no X-Frame-Options)']);
  if (frames && /(^|\s)(\*|https?:)(\s|$)/.test(frames)) found.push(['CHECK', `frame-ancestors allows every site: ${frames.trim()}`]);
  const scripts = (/script-src(?!-)([^;]*)/i.exec(policy) ?? /default-src([^;]*)/i.exec(policy))?.[1];
  if (!policy) found.push(['CHECK', 'no Content-Security-Policy: nothing holds back a script that got into the page']);
  else if (scripts === undefined) found.push(['CHECK', 'the Content-Security-Policy does not limit scripts']);
  else if (/'unsafe-inline'/.test(scripts) && !/'(?:nonce-|sha(?:256|384|512)-|strict-dynamic)/.test(scripts))
    found.push(['CHECK', "script-src has 'unsafe-inline' and no nonce or hash: injected scripts run"]);
  if (!/nosniff/i.test(headers['x-content-type-options'] ?? '')) found.push(['CHECK', 'no "X-Content-Type-Options: nosniff"']);
  return found;
}

/** DMARC of the host, or of the nearest name above it. `ask` is the DNS question, so that a test can answer it. */
export async function judgeMail(host, ask = resolveTxt) {
  if (isIP(host.replace(/^\[|\]$/g, '')) || !host.includes('.') || /\.(?:local|localhost|test|internal|example|invalid)$/i.test(host))
    return [];
  const labels = host.replace(/\.$/, '').split('.');
  for (let i = 0; i < labels.length - 1; i++) {
    const name = labels.slice(i).join('.');
    let records;
    try {
      records = (await ask(`_dmarc.${name}`)).map((parts) => parts.join('')).filter((x) => /^v=DMARC1\b/i.test(x));
    } catch (error) {
      // No record is an answer. Everything else is a question that nobody answered.
      if (!['ENOTFOUND', 'ENODATA'].includes(error.code))
        return [['CHECK', `mail: DNS gave no answer for _dmarc.${name} (${error.code}). Ask again, this says nothing about the record`]];
      continue;
    }
    if (!records.length) continue;
    if (records.length > 1) return [['CHECK', `mail: ${name} has ${records.length} DMARC records, so none of them counts`]];
    const tag = (key) => new RegExp(`;\\s*${key}\\s*=\\s*(\\w+)`, 'i').exec(records[0])?.[1].toLowerCase();
    const policy = tag('p') ?? 'none',
      below = tag('sp') ?? policy;
    if (i > 0 && below === 'none')
      return [
        ['CHECK', `mail: the DMARC record of ${name} only watches this name (${tag('sp') ? 'sp' : 'p'}=none): it does not stop false mail`],
      ];
    if (i > 0) return [];
    if (policy === 'none') return [['CHECK', `mail: the DMARC record of ${name} only watches (p=none): it does not stop false mail`]];
    return below === 'none' ? [['CHECK', `mail: sp=none leaves every name below ${name} open for false mail`]] : [];
  }
  return [['CHECK', `mail: ${host} has no DMARC record: anybody can send mail with this name as the sender`]];
}

const names = { type: 'string', multiple: true };
runMain(
  import.meta.url,
  USAGE,
  { header: names, api: names, timeout: { type: 'string', default: '15000' }, json: { type: 'boolean' } },
  async (values, urls) => {
    if (urls.length !== 1 || !/^https?:\/\//.test(urls[0])) throw usageError('give one URL that starts with http:// or https://');
    const start = new URL(urls[0]),
      timeout = wholeNumber(values.timeout, '--timeout', 1),
      login = headersFromEnv(values.header),
      found = [],
      add = (where, items) => {
        for (const item of items) if (item) found.push({ level: item[0], where, what: item[1] });
      };
    const get = (target, headers = {}) => request(new URL(target, start), { timeout, headers });
    const page = await get(start, login);
    if (page.error) throw new Error(`the site gives no answer: ${page.error}`);
    if (page.status >= 300 && page.status < 400) throw new Error(`the address moves to ${page.headers.location}. Give that address`);
    if (page.status >= 400) throw new Error(`the page gives status ${page.status}`);
    const secure = start.protocol === 'https:';
    add(start.pathname, [...judgeCookies(page.headers['set-cookie'], secure), ...judgePolicy(page.headers)]);

    if (secure) {
      const plain = await request(`http://${start.hostname}${start.pathname}`, { timeout });
      if (!plain.error && !/^https:/i.test(plain.headers.location ?? ''))
        add('http://', [['CHECK', `plain http answers ${plain.status} and does not move to https`]]);
      if (!page.headers['strict-transport-security'])
        add(start.pathname, [['CHECK', 'no Strict-Transport-Security: the first visit can be caught over plain http']]);
    }
    add('DNS', await judgeMail(start.hostname));
    for (const target of [start.href, ...(values.api ?? [])]) {
      if (new URL(target, start).origin !== start.origin)
        throw usageError('--api must be on the same site, because it gets the same login');
      for (const origin of [OTHER, 'null', `https://${start.hostname}.another-site.example`]) {
        const verdict = judgeOrigin((await get(target, { ...login, origin })).headers, origin);
        if (verdict) {
          add(new URL(target, start).pathname, [verdict]);
          break;
        }
      }
    }
    await Promise.all(
      FILES.map(async ([path, sign]) => {
        const r = await get(path);
        if (r.status === 200 && sign.test(r.body.toString('latin1'))) add(path, [['OPEN', 'anybody can download this file']]);
      }),
    );
    const scripts = [...page.body.toString().matchAll(/<script[^>]+src=["']?([^"'\s>]+)/gi)]
      .map((m) => new URL(m[1].replaceAll('&amp;', '&'), start))
      .filter((url) => url.origin === start.origin);
    let maps = 0;
    await Promise.all(
      scripts.slice(0, 8).map(async (url) => {
        const text = (await get(url)).body.toString();
        const map = /\/\/[#@] sourceMappingURL=(?!data:)(\S+)\s*$/.exec(text)?.[1];
        if (!map) return;
        const r = await get(new URL(map, url));
        if (r.status === 200 && /"sources"\s*:/.test(r.body.toString())) maps++;
      }),
    );
    if (maps)
      add('scripts', [['CHECK', `${maps} source maps are public: the readable source code of the browser part. Right for open source`]]);

    found.sort((a, b) => b.level.localeCompare(a.level));
    const open = found.some((x) => x.level === 'OPEN');
    if (values.json) print(JSON.stringify(found, null, 2));
    else
      print(
        found.length
          ? table([['level', 'where', 'what'], ...found.map((x) => [x.level, x.where, x.what])])
          : 'clear: none of these checks matched.',
      );
    return open ? 1 : found.length ? 2 : 0;
  },
);
