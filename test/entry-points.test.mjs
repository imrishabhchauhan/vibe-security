import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { readEntries } from '../skills/vibe-security/scripts/entry-points.mjs';
import { run } from './helpers/run.mjs';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'entry-points-'));
after(() => fs.rmSync(dir, { recursive: true, force: true }));
const names = (list) => list.map((e) => `${e.name}:${e.checks.join('+') || 'none'}`);

test('server actions: each function is judged by its own text', () => {
  const file = `'use server';
export async function save({ id }: { id: string }): Promise<{ ok: boolean }> {
  const user = await requireUser();
  await db.update(notes).set({}).where(eq(notes.id, id));
  return { ok: true };
}
// await requireUser() in a comment is no check
export async function remove(id: string) {
  await admin.from('notes').delete().eq('id', id);
}
export const add = async (form: FormData) => {
  await db.insert(notes).values({});
};`;
  const list = readEntries('app/actions.ts', file);
  assert.deepEqual(names(list), ['save:requireUser', 'remove:none', 'add:none']);
  assert.deepEqual(
    list.map((e) => [e.skipsRows, e.writes]),
    [
      [false, true],
      [true, true],
      [false, true],
    ],
  );
  assert.equal(list[1].where, 'app/actions.ts:8');
});

test('actions inside a component, routes, api pages, edge functions, proxy and pages that write', () => {
  assert.deepEqual(
    names(
      readEntries(
        'app/x/page.tsx',
        `export default function P() { async function send(f) { 'use server'; await db.insert(x).values(f); } return <form action={send} />; }`,
      ),
    ),
    ['send:none'],
  );
  assert.deepEqual(
    names(
      readEntries(
        'src/app/api/a/route.ts',
        `export const dynamic = 'force-dynamic';\nexport async function GET() { return Response.json(await auth()); }\nexport function POST() { return new Response(); }`,
      ),
    ),
    ['GET:auth', 'POST:none'],
  );
  assert.deepEqual(names(readEntries('pages/api/hello.ts', 'export default async function handler(req, res) { res.json({}); }')), [
    'handler:none',
  ]);
  assert.deepEqual(names(readEntries('supabase/functions/report/index.ts', 'Deno.serve(async () => new Response())')), ['report:none']);
  assert.equal(readEntries('supabase/functions/_shared/index.ts', 'export const a = 1').length, 0);
  assert.equal(readEntries('proxy.ts', 'export function proxy() {}')[0].kind, 'proxy');
  assert.equal(
    readEntries('app/thanks/page.tsx', `export default async function P() { await supabase.from('orders').update({ paid: true }); }`)[0]
      .kind,
    'page',
  );
  for (const calm of [
    ['app/page.tsx', 'export default function P() { return <p />; }'],
    ['lib/a.ts', 'export async function a() {}'],
    ['app/list/page.tsx', `'use client';\nadmin.from('x').update({})`],
  ])
    assert.equal(readEntries(...calm).length, 0, calm[0]);
});

test('names of the project count with --check, and exit codes', async () => {
  fs.mkdirSync(path.join(dir, 'app', 'api', 'a'), { recursive: true });
  const none = await run('entry-points.mjs', [dir]);
  assert.equal(none.code, 2, 'nothing found is not a pass');
  fs.writeFileSync(
    path.join(dir, 'app', 'api', 'a', 'route.ts'),
    'export async function GET() { await mustOwn(1); return new Response(); }',
  );
  assert.equal((await run('entry-points.mjs', [dir])).code, 2);
  const known = await run('entry-points.mjs', [dir, '--check', 'mustOwn']);
  assert.equal(known.code, 0, known.all);
  fs.writeFileSync(
    path.join(dir, 'auth.ts'),
    `import { cookies } from 'next/headers';\nconst { data } = await supabase.auth.getSession();`,
  );
  const session = await run('entry-points.mjs', [dir, '--check', 'mustOwn']);
  assert.equal(session.code, 2);
  assert.match(session.stdout, /does not prove it: auth\.ts/);
});
