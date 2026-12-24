// Shared helpers for the scripts in this folder. Node 22 or later, no dependencies.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import zlib from 'node:zlib';

// ---------- command line ----------

const isMain = (metaUrl) => process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(metaUrl);

/** Runs `main(values, positionals)` when the file is started directly. Exit code 2 means "could not tell". */
export async function runMain(metaUrl, usage, options, main) {
  if (!isMain(metaUrl)) return;
  try {
    const { values, positionals } = parseArgs({ options: { ...options, help: { type: 'boolean', short: 'h' } }, allowPositionals: true });
    if (values.help) return console.log(usage);
    process.exitCode = (await main(values, positionals)) ?? 0;
  } catch (error) {
    console.error(`error: ${safe(error.message)}`);
    if (error.code?.startsWith?.('ERR_PARSE_ARGS') || error.showUsage) console.error(`\n${usage}`);
    process.exitCode = 2;
  }
}

export function usageError(message) {
  return Object.assign(new Error(message), { showUsage: true });
}

export function wholeNumber(value, name, min = 0) {
  const n = Number(value);
  if (!Number.isInteger(n) || n < min) throw usageError(`${name} must be a whole number of ${min} or more`);
  return n;
}

/** Reads JSON or SQL text. Windows PowerShell 5 writes `>` files as UTF-16, so the byte order mark decides. */
export function readText(file) {
  const raw = file === '-' ? fs.readFileSync(0) : fs.readFileSync(file);
  const text = raw[0] === 0xff && raw[1] === 0xfe ? raw.toString('utf16le') : raw.toString('utf8');
  return text.replace(/^\uFEFF/, '');
}

// ---------- secrets ----------

const secrets = new Set();

export function addSecret(value) {
  // Of `sid=abc; theme=dark` the values are secret. The names are not: hiding them would garble the report.
  const parts = value.split(/;\s*|\s+/).map((part) => part.replace(/^[\w.$-]+=(?=[^=])/, ''));
  for (const part of [value, ...parts]) if (part.length >= 6) secrets.add(part);
}

/** Removes known secret values, and what looks like a password or token, from any text before it is printed. */
export function safe(text) {
  let out = String(text);
  for (const secret of [...secrets].sort((a, b) => b.length - a.length)) out = out.replaceAll(secret, '[hidden]');
  return out
    .replace(/(\/\/)[^/\s:@]*:[^/\s@]*@/g, '$1[hidden]@')
    .replace(/\b(bearer|basic) [\w.~+/=-]{8,}/gi, '$1 [hidden]')
    .replace(/((?:password|passwd|secret|token|api[_-]?key)\s*[=:]\s*)[^\s"'&$%\\]+/gi, '$1[hidden]');
}

export const print = (text = '') => console.log(safe(text));

/** Reads one value by the NAME of its environment variable. The value never appears in a message. */
export function fromEnv(name) {
  const value = process.env[name];
  // Somebody may give the secret itself instead of a name, so only a usual name is repeated.
  if (!value)
    throw new Error(
      /^[A-Z][A-Z0-9_]*$/.test(name)
        ? `environment variable ${name} is not set or empty`
        : 'a variable is not set. Give the NAME of an environment variable, not the value',
    );
  addSecret(value);
  return value;
}

/** Turns ["Cookie=USER_A_COOKIE"] into { cookie: <value of USER_A_COOKIE> }. */
export function headersFromEnv(pairs = []) {
  return Object.fromEntries(
    pairs.map((pair) => {
      const [, header, name] = /^([\w-]+)=([A-Za-z_]\w*)$/.exec(pair) ?? [];
      if (!name)
        throw usageError(
          'headers are given as Header-Name=ENV_NAME, for example Cookie=USER_A_COOKIE (the name of the variable, not its value)',
        );
      return [header.toLowerCase(), fromEnv(name)];
    }),
  );
}

/** A URL that can be printed: no user info, no fragment, no values of secret-looking query names. */
export function safeUrl(input) {
  const url = new URL(input);
  url.username = url.password = url.hash = '';
  for (const key of [...url.searchParams.keys()]) {
    if (/key|token|secret|sig|pass|auth|code|session|credential/i.test(key)) url.searchParams.set(key, 'hidden');
  }
  return url.href;
}

// ---------- requests ----------

const unpack = { gzip: zlib.gunzipSync, br: zlib.brotliDecompressSync, deflate: zlib.inflateSync };

export const shortHash = (data) => createHash('sha256').update(data).digest('hex').slice(0, 12);

/**
 * One HTTP/1.1 request, redirects not followed. Resolves always: a failure is in `error`.
 * `hold` is called when the connection is open; the request leaves when its promise resolves. So many can leave at once.
 */
export function request(target, { method = 'GET', headers = {}, body, hold, timeout = 30_000 } = {}) {
  const url = new URL(target);
  return new Promise((resolve) => {
    const r = { status: 0, headers: {}, body: Buffer.alloc(0), error: null };
    const chunks = [];
    const finish = (error) => {
      clearTimeout(timer);
      if (error) r.error = error.code ?? error.message;
      const raw = Buffer.concat(chunks);
      try {
        r.body = raw.length && unpack[r.headers['content-encoding']] ? unpack[r.headers['content-encoding']](raw) : raw;
      } catch {
        r.body = raw;
        r.error ??= 'body could not be decompressed';
      }
      r.hash = shortHash(r.body);
      resolve(r);
    };
    const secure = url.protocol === 'https:';
    const req = (secure ? https : http).request(url, {
      method,
      agent: false,
      headers: {
        'accept-encoding': 'gzip, br',
        accept: '*/*',
        'user-agent': 'vibe-security',
        ...(body ? { 'content-length': Buffer.byteLength(body) } : {}),
        ...headers,
      },
    });
    const timer = setTimeout(() => req.destroy(new Error(`no complete answer in ${timeout} ms`)), timeout);
    req.on('response', (res) => {
      Object.assign(r, { status: res.statusCode, headers: res.headers });
      res.on('error', () => {}); // the 'close' handler below reports it
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('close', () => finish(res.complete ? null : (res.errored ?? new Error('answer was cut off'))));
    });
    req.on('error', (error) => {
      if (!r.status) finish(error);
    });
    if (hold) req.on('socket', (socket) => socket.once(secure ? 'secureConnect' : 'connect', () => hold().then(() => req.end(body))));
    else req.end(body);
  });
}

/** The part of a body that fits in one line of a report. */
export const excerpt = (body, length = 160) => safe(body.toString('utf8').replace(/\s+/g, ' ').trim()).slice(0, length);

// ---------- words ----------

export function table(rows) {
  const widths = rows[0].map((_, i) => Math.max(...rows.map((row) => String(row[i]).length)));
  return rows
    .map((row) =>
      row
        .map((cell, i) => String(cell).padEnd(widths[i]))
        .join('  ')
        .trimEnd(),
    )
    .join('\n');
}
