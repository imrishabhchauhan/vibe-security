#!/usr/bin/env node
// Looks for secret keys in files, in the code a site sends to the browser, and in the git history. Values are never printed.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { print, request, runMain, table, usageError, wholeNumber } from './lib.mjs';

const USAGE = `Usage: node secret-scan.mjs <folder or file> [...]     for example .next/static dist build
       node secret-scan.mjs --url https://example.com    the page and the scripts it loads from its own site
       node secret-scan.mjs --git [repository]           every change in the history of all branches, with the first commit
       node secret-scan.mjs dist --git                   both: the built files and the whole history. --url can be added too

  --max-mb N      skips larger files, default 20
  --json
Give the BUILT browser files, not the source: a build puts values of NEXT_PUBLIC_, VITE_ and other public variables into them.
SECRET = a key that must never be public: make a new one, switch off the old one, then remove it. Removing alone is not enough.
CHECK = depends on the settings of the key. Keys that are made to be public are counted, not reported.
Exit code: 0 none found, 1 SECRET, 2 CHECK, or nothing was read. It knows common key shapes only: "none found" is no proof.`;

// Shapes with a clear mark. Each has `level` or a function that decides it from the match.
const KINDS = [
  { kind: 'private key', level: 'SECRET', re: /-----BEGIN (?:[A-Z]+ )*PRIVATE KEY-----(?:\\n|\s)*[A-Za-z0-9+/=]{20}/g },
  { kind: 'Supabase secret key', level: 'SECRET', re: /\bsb_secret_[\w-]{20,}/g },
  { kind: 'Supabase account token', level: 'SECRET', re: /\bsbp_[a-f0-9]{40}\b/g },
  { kind: 'Stripe secret key', level: 'SECRET', re: /\b[sr]k_live_[A-Za-z0-9]{16,}/g },
  { kind: 'Stripe test key', level: 'CHECK', re: /\b[sr]k_test_[A-Za-z0-9]{16,}/g },
  { kind: 'webhook secret', level: 'SECRET', re: /\bwhsec_[A-Za-z0-9+/=]{20,}/g },
  { kind: 'AWS access key', level: 'SECRET', re: /\b(?:AKIA|ASIA)[A-Z2-7]{16}\b/g },
  { kind: 'GitHub token', level: 'SECRET', re: /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_\w{60,})/g },
  { kind: 'npm token', level: 'SECRET', re: /\bnpm_[A-Za-z0-9]{36}\b/g },
  { kind: 'AI provider key', level: 'SECRET', re: /\bsk-(?:ant-|proj-|svcacct-|or-)[\w-]{20,}/g },
  { kind: 'Slack token', level: 'SECRET', re: /\bxox[abeoprs]-[\w-]{20,}/g },
  { kind: 'SendGrid key', level: 'SECRET', re: /\bSG\.[\w-]{20,}\.[\w-]{30,}/g },
  { kind: 'Google client secret', level: 'SECRET', re: /\bGOCSPX-[\w-]{20,}/g },
  { kind: 'Google API key (safe only with a limit to your site and to the APIs it needs)', level: 'CHECK', re: /\bAIza[\w-]{35}/g },
  {
    kind: 'database address with a password',
    level: 'SECRET',
    re: /\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|rediss?):\/\/[^\s:@/"'`]*:([^\s@/"'`]{3,})@[\w.-]+/g,
  },
  { kind: 'signed token', re: /\beyJ[\w-]{10,}\.eyJ[\w-]{10,}\.[\w-]{20,}/g },
  {
    kind: 'public key',
    level: 'public',
    re: /\b(?:sb_publishable_[\w-]{20,}|pk_(?:live|test)_[A-Za-z0-9]{16,}|rzp_(?:live|test)_[A-Za-z0-9]{10,})/g,
  },
  {
    kind: 'public variable with the name of a secret',
    level: 'CHECK',
    re: /\b(?:NEXT_PUBLIC|VITE|REACT_APP|EXPO_PUBLIC|NUXT_PUBLIC|GATSBY)_\w*(?:SECRET|SERVICE_ROLE|PRIVATE|PASSWORD)\w*/g,
  },
];
const EXAMPLE =
  /x{5,}|\*{3,}|\.{3}|example|your[-_]?|changeme|placeholder|<[^>]*>|\$\{|(.)\1{7,}|:(?:password|postgres|pass|user)@|@(?:localhost|127\.0\.0\.1|db|postgres|host)$/i;

/** A signed token (JWT) says who it is for. The middle part can be read by anybody. */
function tokenKind(token) {
  try {
    const claims = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString());
    if (claims.role === 'service_role') return { kind: 'Supabase service_role key (skips row security)', level: 'SECRET' };
    if (claims.role === 'anon') return { kind: 'public key', level: 'public' };
    return { kind: `signed token${claims.exp && claims.exp * 1000 < Date.now() ? ', ended' : ''}`, level: 'CHECK' };
  } catch {
    return null;
  }
}

/** Finds keys in a text. Returns { kind, level, shown }: `shown` is only the first letters and the length. */
export function findSecrets(text) {
  const found = [];
  for (const { kind, level, re } of KINDS)
    for (const match of text.matchAll(re)) {
      const [value] = match;
      const isName = kind.startsWith('public variable');
      if (!isName && EXAMPLE.test(value)) continue;
      const what = level ? { kind, level } : tokenKind(value);
      if (!what) continue;
      const shown = isName
        ? value
        : kind.startsWith('database')
          ? value.replace(/:[^:@/]*@.*/, ':...')
          : `${value.slice(0, kind === 'private key' ? 27 : 9)}... (${value.length} characters)`;
      found.push({ ...what, shown, value });
    }
  return found;
}

/** Collects what was found, once per place and value, or once per value with only the first place. */
function collector(firstOnly) {
  const seen = new Map();
  let publicKeys = 0;
  return {
    add(place, text) {
      for (const { value, ...item } of findSecrets(text)) {
        if (item.level === 'public') publicKeys++;
        else {
          const key = firstOnly ? value : `${place}\n${value}`;
          if (!seen.has(key)) seen.set(key, { place, ...item });
        }
      }
    },
    result: () => ({ found: [...seen.values()].sort((a, b) => b.level.localeCompare(a.level)), publicKeys }),
  };
}

const SKIP = new Set(['node_modules', '.git', '.venv', 'vendor']);
function* filesIn(target) {
  const info = fs.statSync(target);
  if (info.isFile()) yield { file: target, size: info.size };
  else
    for (const entry of fs.readdirSync(target, { withFileTypes: true })) {
      if (entry.isSymbolicLink() || SKIP.has(entry.name)) continue;
      yield* filesIn(path.join(target, entry.name));
    }
}

async function scanUrl(address, collect) {
  const page = await request(address);
  if (page.error || page.status >= 400) throw new Error(`the page gives ${page.error ?? `status ${page.status}`}`);
  if (page.status >= 300) throw new Error(`the page moves to ${page.headers.location}. Give that address`);
  const html = page.body.toString();
  collect.add('the page itself', html);
  const origin = new URL(address).origin;
  const links = [...html.matchAll(/(?:src|href)=["']?([^"'\s>]+\.m?js(?:\?[^"'\s>]*)?)/gi), ...html.matchAll(/"([^"\\]+\.js)\\?"/g)].map(
    (m) => m[1].replaceAll('&amp;', '&'),
  );
  const own = new Set();
  for (const link of links) {
    const url = URL.canParse(link, address) ? new URL(link.startsWith('static/') ? `/_next/${link}` : link, address) : null;
    if (url?.origin === origin) own.add(url.href);
  }
  let read = 1;
  const list = [...own];
  while (list.length)
    await Promise.all(
      list.splice(0, 6).map(async (url) => {
        const r = await request(url);
        if (r.status !== 200) return;
        read++;
        collect.add(new URL(url).pathname, r.body.toString());
      }),
    );
  return read;
}

/** Reads the added lines of every commit. Shows the first commit that added the value. */
async function scanGit(folder, collect) {
  const git = spawn(
    'git',
    ['-C', folder, 'log', '--all', '--reverse', '-p', '-U0', '--no-color', '--no-ext-diff', '--no-textconv', '--format=commit %h %as'],
    {
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    },
  );
  let problem = '',
    commit = '',
    file = '',
    commits = 0;
  git.stderr.on('data', (chunk) => {
    problem += chunk;
  });
  const ended = new Promise((resolve, reject) => {
    git.on('close', resolve);
    git.on('error', () => reject(new Error('git is not installed')));
  });
  ended.catch(() => {});
  let pem = '';
  for await (const line of readline.createInterface({ input: git.stdout, crlfDelay: Number.POSITIVE_INFINITY })) {
    if (/^commit [0-9a-f]+ \d{4}-/.test(line)) {
      commit = line.slice(7);
      commits++;
    } else if (line.startsWith('+++ ')) file = line.slice(4).replace(/^b\//, '');
    else if (line.startsWith('+')) {
      // A private key starts on one line and goes on in the next.
      const text = pem + line.slice(1);
      pem = /-----BEGIN [A-Z ]*PRIVATE KEY-----\s*$/.test(text) ? `${text}\n` : '';
      collect.add(`${commit} ${file}`, text);
    }
  }
  if ((await ended) !== 0) throw new Error(`git: ${problem.trim().split('\n')[0]}`);
  return commits;
}

runMain(
  import.meta.url,
  USAGE,
  { url: { type: 'string' }, git: { type: 'boolean' }, 'max-mb': { type: 'string', default: '20' }, json: { type: 'boolean' } },
  async (values, targets) => {
    if (values.url && !/^https?:\/\//.test(values.url)) throw usageError('--url must start with http:// or https://');
    if (!values.url && !values.git && !targets.length) throw usageError('give a folder, --url or --git');
    const limit = wholeNumber(values['max-mb'], '--max-mb', 1) * 1e6,
      files = collector(false),
      history = collector(true),
      skipped = [],
      read = {};
    if (values.url) read['files of the site'] = await scanUrl(values.url, files);
    for (const target of targets) if (!fs.existsSync(target)) throw new Error(`${target} does not exist`);
    if (values.git) read.commits = await scanGit(targets[0] ?? '.', history);
    // With --git, a folder that is itself the repository means its history. Its working files hold local settings, not built files.
    const built = targets.filter((target) => !values.git || !fs.existsSync(path.join(target, '.git')));
    if (built.length) read.files = 0;
    for (const target of built)
      for (const { file, size } of filesIn(target)) {
        if (size > limit) skipped.push(file);
        else {
          files.add(path.relative(process.cwd(), file) || file, fs.readFileSync(file, 'utf8'));
          read.files++;
        }
      }
    const parts = [files.result(), history.result()];
    const found = parts.flatMap((x) => x.found).sort((a, b) => b.level.localeCompare(a.level));
    const publicKeys = parts[0].publicKeys + parts[1].publicKeys;
    const nothing = Object.values(read).some((n) => !n);
    const has = (level) => found.some((x) => x.level === level);
    if (values.json) print(JSON.stringify({ read, found, publicKeys, skipped }, null, 2));
    else {
      if (found.length) console.log(table([['level', 'what', 'shown', 'where'], ...found.map((x) => [x.level, x.kind, x.shown, x.place])]));
      print(
        `\n${Object.entries(read)
          .map(([unit, n]) => `${n} ${unit}`)
          .join(' and ')} read, ${found.length} found, ${publicKeys} keys that are made to be public.`,
      );
      for (const file of skipped) print(`skipped, too large: ${file}`);
      if (has('SECRET'))
        print('Make new keys first and switch off the old ones. A key that was public once stays known, also after a force push.');
    }
    return has('SECRET') ? 1 : has('CHECK') || nothing ? 2 : 0;
  },
);
