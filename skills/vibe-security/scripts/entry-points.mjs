#!/usr/bin/env node
// Lists every place where a request enters a Next.js or Supabase project, and what is seen there about the caller.
import fs from 'node:fs';
import path from 'node:path';
import { print, runMain, table, usageError } from './lib.mjs';

const USAGE = `Usage: node entry-points.mjs [folder] [--check requireAdmin,canEdit] [--json]

  --check NAMES   more function names of this project that check a user, separated by commas
Finds Server Actions ("use server"), route handlers, pages/api, Supabase Edge Functions, proxy or middleware files, and pages that write
or skip row security. For each one it says which check of the caller it sees in that function, whether the function uses a client that skips row security, and whether it writes.
It reads text and follows no calls: NONE SEEN means "open this file", not "there is a hole", and a check that is seen can still be the wrong
one (signed in, but not the owner). Its use is that no entry is forgotten.
Exit code: 0 a check is seen everywhere, 2 there are entries to read, or none was found.`;

const SKIP = new Set(['node_modules', '.git', '.next', 'dist', 'build', 'out', 'coverage', '.vercel', '.turbo']);
const METHODS = 'GET|POST|PUT|PATCH|DELETE|OPTIONS|HEAD';
const CHECKS =
  /\b(auth|getAuth|currentUser|getCurrentUser|requireUser|requireAuth|requireAdmin|requireRole|getServerSession|getClaims|getUser|getSession|verifySession|validateRequest|verifyIdToken|jwtVerify|protect|withAuth|constructEvent|constructEventAsync|timingSafeEqual|verifySignature|withSupabase)\s*(?:<[^>]*>)?\(/g;
const SKIPS_ROWS =
  /\b(supabaseAdmin|adminClient|createAdminClient|createServiceClient|admin\s*\.\s*(?:from|rpc|storage|auth)|SERVICE_ROLE|SUPABASE_SECRET_KEY)\b/;
const WRITES =
  /\.(insert|update|upsert|delete|deleteMany|updateMany|create|createMany|remove|rpc|execute)\s*\(|\b(INSERT INTO|UPDATE|DELETE FROM)\b/;

const PAGE_WRITES = /\.(insert|update|upsert|deleteMany|updateMany|createMany)\s*\(|\b(INSERT INTO|DELETE FROM)\b/;

/** Text without comments. Strings stay, because a path or SQL text matters. */
const withoutComments = (text) =>
  text.replace(/\/\*[\s\S]*?\*\/|(^|[^:"'`\\])\/\/[^\n]*/g, (all, before = '') => before + all.slice(before.length).replace(/[^\n]/g, ' '));

/** The text from `start` to the end of the block that opens after the parameters. */
function bodyFrom(text, start) {
  let depth = 0,
    round = 0,
    opened = false;
  for (let i = start; i < text.length; i++) {
    const c = text[i];
    if (c === '(') round++;
    else if (c === ')') round--;
    else if (c === '{' && round === 0) {
      depth++;
      opened = true;
    } else if (c === '}' && round === 0 && opened && --depth === 0) {
      // `({ id }: { id: string }): Promise<{ ok: boolean }> {`: a type in front of the real block.
      if (!/^\s*(?:>|\||&|\[\])/.test(text.slice(i + 1, i + 20)) || /=>\s*$/.test(text.slice(0, start))) return text.slice(start, i + 1);
      opened = false;
    } else if (c === ';' && round === 0 && depth === 0) return text.slice(start, i);
  }
  return text.slice(start);
}

/** Exported functions of a file: `export async function name(` and `export const name = `. */
function exportsOf(text, names = '\\w+') {
  const found = [];
  for (const m of text.matchAll(
    new RegExp(
      `^export\\s+(?:default\\s+)?(?:async\\s+)?function\\s*(${names})?\\s*[(<]|^export\\s+const\\s+(${names})\\s*(?::[^=]+)?=`,
      'gm',
    ),
  ))
    found.push({ name: m[1] ?? m[2] ?? 'default', at: m.index, body: bodyFrom(text, m.index) });
  return found;
}

export function readEntries(file, raw, extra = []) {
  const text = withoutComments(raw.replaceAll('\r\n', '\n'));
  const place = file.replaceAll('\\', '/');
  const line = (at) => text.slice(0, at).split('\n').length;
  let kind = null,
    list = [];
  if (/(^|\/)supabase\/functions\/(?!_shared\/)[^/]+\/index\.[jt]sx?$/.test(place))
    [kind, list] = ['edge function', [{ name: place.split('/').at(-2), at: 0, body: text }]];
  else if (/(^|\/)route\.[jt]sx?$/.test(place)) [kind, list] = ['route', exportsOf(text, METHODS).filter((x) => x.name !== 'default')];
  else if (/(^|\/)pages\/api\/.+\.[jt]sx?$/.test(place))
    [kind, list] = [
      'api page',
      exportsOf(text).filter((x) => x.name === 'default' || /export\s+default/.test(text.slice(x.at, x.at + 20))),
    ];
  else if (/^\s*(['"])use server\1/.test(text)) [kind, list] = ['server action', exportsOf(text)];
  else {
    // Actions inside a component: a function whose first line is "use server".
    for (const m of text.matchAll(/(?:async\s+function\s+(\w+)|(?:const|let)\s+(\w+)\s*=\s*async)[^{]*\{\s*(['"])use server\3/g))
      list.push({ name: m[1] ?? m[2], at: m.index, body: bodyFrom(text, m.index) });
    if (list.length) kind = 'server action';
    else if (/(^|\/)(proxy|middleware)\.[jt]s$/.test(place)) [kind, list] = ['proxy', [{ name: 'matcher', at: 0, body: text }]];
    // A page is an entry too. Only those that write or skip row security are listed, or the list gets long.
    else if (
      /(^|\/)(page|layout)\.[jt]sx?$/.test(place) &&
      !/^\s*(['"])use client\1/.test(text) &&
      (SKIPS_ROWS.test(text) || PAGE_WRITES.test(text))
    )
      [kind, list] = ['page', [{ name: place.split('/').slice(-2).join('/'), at: 0, body: text }]];
  }
  const own = extra.length ? new RegExp(`\\b(${extra.join('|')})\\s*\\(`, 'g') : null;
  return list.map(({ name, at, body }) => {
    const checks = new Set([...body.matchAll(CHECKS), ...(own ? body.matchAll(own) : [])].map((m) => m[1]));
    return { kind, name, where: `${place}:${line(at)}`, checks: [...checks], skipsRows: SKIPS_ROWS.test(body), writes: WRITES.test(body) };
  });
}

function* sources(folder) {
  for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
    if (entry.isSymbolicLink() || SKIP.has(entry.name)) continue;
    const full = path.join(folder, entry.name);
    if (entry.isDirectory()) yield* sources(full);
    else if (/\.(m?[jt]sx?)$/.test(entry.name) && !/\.(test|spec|d)\.[mjt]+sx?$/.test(entry.name)) yield full;
  }
}

runMain(import.meta.url, USAGE, { check: { type: 'string' }, json: { type: 'boolean' } }, async (values, folders) => {
  const root = folders[0] ?? '.';
  if (!fs.existsSync(root)) throw new Error(`${root} does not exist`);
  const extra = (values.check ?? '').split(',').filter(Boolean);
  if (extra.some((name) => !/^[\w$]+$/.test(name))) throw usageError('--check takes function names, for example requireAdmin,canEdit');
  const files = [...sources(root)].map((file) => ({
    file: path.relative(root, file).replaceAll('\\', '/'),
    text: fs.readFileSync(file, 'utf8'),
  }));
  const entries = files.flatMap(({ file, text }) => readEntries(file, text, extra));
  const trusted = files.filter(
    ({ text }) =>
      !/^\s*(['"])use client\1/.test(text) && /\bauth\s*\.\s*getSession\s*\(/.test(withoutComments(text)) && /server|cookies/.test(text),
  );
  const order = (e) => (e.kind === 'proxy' ? 2 : e.checks.length ? 1 : 0);
  entries.sort((a, b) => order(a) - order(b) || Number(b.skipsRows) - Number(a.skipsRows) || a.where.localeCompare(b.where));
  const open = entries.filter((e) => e.kind !== 'proxy' && !e.checks.length);
  if (values.json) print(JSON.stringify({ entries, unprovenSession: trusted.map((x) => x.file) }, null, 2));
  else if (entries.length) {
    const yes = (x) => (x ? 'yes' : '-');
    console.log(
      table([
        ['check seen', 'kind', 'name', 'skips row security', 'writes', 'where'],
        ...entries.map((e) => [e.checks.join(', ') || 'NONE SEEN', e.kind, e.name, yes(e.skipsRows), yes(e.writes), e.where]),
      ]),
    );
    print(
      `\n${entries.length} entries, ${open.length} without a check that this script knows. Read those first, then ask of each other one: does it check THIS thing, or only a login?`,
    );
    if (trusted.length)
      print(`\nSupabase getSession() in server code reads the cookie and does not prove it: ${trusted.map((x) => x.file).join(', ')}`);
  } else print('No entry was found. This script knows Next.js and Supabase projects only.');
  return !entries.length || open.length || trusted.length ? 2 : 0;
});
