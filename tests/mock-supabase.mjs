// Local stand-in for Supabase (auth + PostgREST subset + storage) over PGlite,
// running Explora's real migrations and RLS. Test scaffolding only.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { makeDb, ROOT } from './shim.mjs';

const PORT = +(process.env.PORT || 8780);
const ORIGIN = `http://127.0.0.1:${PORT}`;
const SECRET = 'mock-jwt-secret';
const AUTOCONFIRM = process.env.AUTOCONFIRM !== '0';
const WEB = path.join(ROOT, 'web');

const db = await makeDb();
let chain = Promise.resolve();
const serial = fn => (chain = chain.then(fn, fn));

// ---------- jwt ----------
const b64u = b => Buffer.from(b).toString('base64url');
function sign(payload) {
  const h = b64u(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const p = b64u(JSON.stringify(payload));
  return `${h}.${p}.${crypto.createHmac('sha256', SECRET).update(`${h}.${p}`).digest('base64url')}`;
}
function verify(tok) {
  const [h, p, s] = String(tok).split('.');
  if (!s || crypto.createHmac('sha256', SECRET).update(`${h}.${p}`).digest('base64url') !== s) return null;
  const pl = JSON.parse(Buffer.from(p, 'base64url'));
  if (pl.exp && pl.exp < Date.now() / 1000) return null;
  return pl;
}
const ANON = sign({ role: 'anon', iss: 'mock' });
const refreshTokens = new Map();

function claims(req) {
  const t = (req.headers.authorization || '').replace(/^Bearer\s+/i, '') || req.headers.apikey;
  const c = verify(t);
  if (!c) return { role: 'anon' };
  return c;
}

// ---------- helpers ----------
const send = (res, code, body, headers = {}) => {
  const isBuf = Buffer.isBuffer(body);
  res.writeHead(code, { 'content-type': isBuf ? headers['content-type'] || 'application/octet-stream' : 'application/json', ...headers });
  res.end(isBuf ? body : body === undefined ? '' : JSON.stringify(body));
};
const readBody = req => new Promise(r => { const ch = []; req.on('data', c => ch.push(c)); req.on('end', () => r(Buffer.concat(ch))); });
const qi = id => '"' + String(id).replace(/"/g, '""') + '"';
function pgErr(res, e, role) {
  const code = e.code || 'P0001';
  const status = code === '42501' ? (role === 'anon' ? 401 : 403) : code === '23505' ? 409 : code === 'PGRST116' ? 406 : 400;
  send(res, status, { code, message: e.message, details: e.detail || null, hint: e.hint || null });
}
async function asRole(c, fn) {
  return serial(() => db.transaction(async tx => {
    const role = c.role === 'authenticated' ? 'authenticated' : c.role === 'service_role' ? 'service_role' : 'anon';
    await tx.exec(`set local role ${role}`);
    await tx.query(`select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claim.role', $2, true)`, [c.sub || '', role]);
    return fn(tx);
  }));
}

// ---------- auth ----------
const userJson = u => ({
  id: u.id, aud: 'authenticated', role: 'authenticated', email: u.email,
  email_confirmed_at: u.email_confirmed_at, confirmed_at: u.email_confirmed_at,
  user_metadata: u.raw_user_meta_data || {}, app_metadata: { provider: 'email', providers: ['email'] },
  created_at: u.created_at, updated_at: u.created_at, identities: [{ id: u.id, user_id: u.id, provider: 'email' }],
});
function session(u) {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const rt = crypto.randomBytes(16).toString('hex');
  refreshTokens.set(rt, u.id);
  return { access_token: sign({ sub: u.id, role: 'authenticated', email: u.email, aud: 'authenticated', exp }), token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: rt, user: userJson(u) };
}
const hashPw = pw => crypto.createHash('sha256').update('mock:' + pw).digest('hex');
const getUser = async (where, v) => (await serial(() => db.query(`select * from auth.users where ${where} = $1`, [v]))).rows[0];

async function auth(req, res, url, body) {
  const p = url.pathname.replace('/auth/v1', '');
  const j = body.length ? JSON.parse(body) : {};
  if (p === '/signup' && req.method === 'POST') {
    if (!j.password || j.password.length < 6) return send(res, 422, { code: 422, error_code: 'weak_password', msg: 'Password should be at least 6 characters.' });
    const existing = await getUser('lower(email)', String(j.email).toLowerCase());
    // Like Supabase: with email confirmation on, a sign-up for a registered email
    // "succeeds" with no identities and sends nothing (so emails can't be probed).
    if (existing && !AUTOCONFIRM) return send(res, 200, { ...userJson({ ...existing, id: crypto.randomUUID() }), identities: [] });
    if (existing) return send(res, 422, { code: 422, error_code: 'user_already_exists', msg: 'User already registered' });
    const r = await serial(() => db.query(`insert into auth.users (email, encrypted_password, raw_user_meta_data, email_confirmed_at) values ($1,$2,$3,$4) returning *`,
      [String(j.email).toLowerCase(), hashPw(j.password), JSON.stringify(j.data || {}), AUTOCONFIRM ? new Date().toISOString() : null]));
    const u = r.rows[0];
    return send(res, 200, AUTOCONFIRM ? session(u) : userJson(u));
  }
  if (p === '/token' && req.method === 'POST') {
    const gt = url.searchParams.get('grant_type');
    if (gt === 'password') {
      const u = await getUser('lower(email)', String(j.email).toLowerCase());
      if (!u || u.encrypted_password !== hashPw(j.password)) return send(res, 400, { code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials' });
      if (!u.email_confirmed_at) return send(res, 400, { code: 400, error_code: 'email_not_confirmed', msg: 'Email not confirmed' });
      return send(res, 200, session(u));
    }
    if (gt === 'refresh_token') {
      const id = refreshTokens.get(j.refresh_token);
      if (!id) return send(res, 400, { code: 400, error_code: 'refresh_token_not_found', msg: 'Invalid Refresh Token' });
      refreshTokens.delete(j.refresh_token);
      return send(res, 200, session(await getUser('id', id)));
    }
  }
  const c = claims(req);
  if (p === '/user' && req.method === 'GET') {
    if (!c.sub) return send(res, 401, { code: 401, msg: 'invalid JWT' });
    return send(res, 200, userJson(await getUser('id', c.sub)));
  }
  if (p === '/user' && req.method === 'PUT') {
    if (!c.sub) return send(res, 401, { code: 401, msg: 'invalid JWT' });
    if (j.password) await serial(() => db.query('update auth.users set encrypted_password = $1 where id = $2', [hashPw(j.password), c.sub]));
    return send(res, 200, userJson(await getUser('id', c.sub)));
  }
  if (p === '/logout') return send(res, 204);
  if (p === '/recover') return send(res, 200, {});
  if (p === '/resend') return send(res, 200, {});
  send(res, 404, { msg: 'not found ' + p });
}

// ---------- PostgREST subset ----------
function parseIn(v) {
  return v.replace(/^\(|\)$/g, '').match(/("([^"]|"")*"|[^,]+)/g).map(x => x.replace(/^"|"$/g, '').replace(/""/g, '"'));
}
function where(url, params) {
  const conds = [];
  for (const [k, v] of url.searchParams) {
    if (['select', 'order', 'limit', 'offset', 'on_conflict', 'columns'].includes(k)) continue;
    const m = v.match(/^(not\.)?(eq|neq|gt|gte|lt|lte|like|ilike|is|in)\.(.*)$/s);
    if (!m) throw Object.assign(new Error('unsupported filter ' + k + '=' + v), { code: 'PGRST100' });
    const [, not, op, raw] = m;
    let sql;
    if (op === 'is') sql = `${qi(k)} is ${raw === 'null' ? 'null' : raw === 'true' ? 'true' : 'false'}`;
    else if (op === 'in') { const items = parseIn(raw); sql = items.length ? `${qi(k)} in (${items.map(x => { params.push(x); return '$' + params.length; }).join(',')})` : 'false'; }
    else {
      params.push(op === 'like' || op === 'ilike' ? raw.replace(/\*/g, '%') : raw);
      sql = `${qi(k)} ${{ eq: '=', neq: '<>', gt: '>', gte: '>=', lt: '<', lte: '<=', like: 'like', ilike: 'ilike' }[op]} $${params.length}`;
    }
    conds.push(not ? `not (${sql})` : sql);
  }
  return conds.length ? ' where ' + conds.join(' and ') : '';
}
function cols(url) {
  const s = url.searchParams.get('select');
  if (!s || s === '*') return '*';
  return s.split(',').map(c => qi(c.trim())).join(',');
}
async function rest(req, res, url, body) {
  const c = claims(req);
  const parts = url.pathname.replace('/rest/v1/', '').split('/');
  try {
    if (parts[0] === 'rpc') {
      const args = body.length ? JSON.parse(body) : {};
      const keys = Object.keys(args);
      const out = await asRole(c, tx => tx.query(`select public.${qi(parts[1])}(${keys.map((k, i) => `${qi(k)} => $${i + 1}`).join(', ')}) as r`,
        keys.map(k => (args[k] !== null && typeof args[k] === 'object' && !Array.isArray(args[k]) ? JSON.stringify(args[k]) : args[k]))));
      return send(res, 200, out.rows[0].r ?? null);
    }
    const table = `public.${qi(parts[0])}`;
    const params = [];
    const prefer = req.headers.prefer || '';
    const wantRows = /return=representation/.test(prefer);
    if (req.method === 'GET') {
      let sql = `select ${cols(url)} from ${table}${where(url, params)}`;
      const ord = url.searchParams.get('order');
      if (ord) sql += ' order by ' + ord.split(',').map(o => { const [col, dir, nulls] = o.split('.'); return `${qi(col)} ${dir === 'desc' ? 'desc' : 'asc'}${nulls ? ' ' + nulls.replace('nulls', 'nulls ') : ''}`; }).join(', ');
      if (url.searchParams.get('limit')) sql += ' limit ' + (+url.searchParams.get('limit'));
      if (url.searchParams.get('offset')) sql += ' offset ' + (+url.searchParams.get('offset'));
      const r = await asRole(c, tx => tx.query(sql, params));
      if (/vnd\.pgrst\.object/.test(req.headers.accept || '')) {
        if (r.rows.length !== 1) return send(res, 406, { code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned' });
        return send(res, 200, r.rows[0]);
      }
      return send(res, 200, r.rows);
    }
    if (req.method === 'POST') {
      const rows = [].concat(JSON.parse(body));
      const keys = [...new Set(rows.flatMap(Object.keys))];
      const vals = rows.map(row => '(' + keys.map(k => { params.push(row[k] !== null && typeof row[k] === 'object' && !Array.isArray(row[k]) ? JSON.stringify(row[k]) : row[k] ?? null); return row[k] === undefined ? 'default' : '$' + params.length; }).join(',') + ')').join(',');
      let sql = `insert into ${table} (${keys.map(qi).join(',')}) values ${vals}`;
      const oc = url.searchParams.get('on_conflict');
      if (oc) sql += ` on conflict (${oc.split(',').map(qi).join(',')}) do ${/ignore-duplicates/.test(prefer) ? 'nothing' : 'update set ' + keys.map(k => `${qi(k)} = excluded.${qi(k)}`).join(',')}`;
      if (wantRows) sql += ' returning ' + cols(url);
      const r = await asRole(c, tx => tx.query(sql, params));
      return send(res, 201, wantRows ? r.rows : undefined);
    }
    if (req.method === 'PATCH') {
      const row = JSON.parse(body);
      const sets = Object.keys(row).map(k => { params.push(row[k] !== null && typeof row[k] === 'object' && !Array.isArray(row[k]) ? JSON.stringify(row[k]) : row[k]); return `${qi(k)} = $${params.length}`; });
      let sql = `update ${table} set ${sets.join(',')}${where(url, params)}`;
      if (wantRows) sql += ' returning ' + cols(url);
      const r = await asRole(c, tx => tx.query(sql, params));
      return send(res, wantRows ? 200 : 204, wantRows ? r.rows : undefined);
    }
    if (req.method === 'DELETE') {
      await asRole(c, tx => tx.query(`delete from ${table}${where(url, params)}`, params));
      return send(res, 204);
    }
  } catch (e) { return pgErr(res, e, c.role); }
  send(res, 404, { message: 'not found' });
}

// ---------- storage ----------
const blobs = new Map(); // bucket/path -> {buf, type}
const signTokens = new Map();
async function storage(req, res, url, body) {
  const c = claims(req);
  const p = decodeURIComponent(url.pathname.replace('/storage/v1/object/', ''));
  try {
    if (p.startsWith('public/') && req.method === 'GET') {
      const key = p.slice(7);
      const b = (await serial(() => db.query('select public from storage.buckets where id = $1', [key.split('/')[0]]))).rows[0];
      const f = blobs.get(key);
      if (!b || !b.public || !f) return send(res, 404, { message: 'not found' });
      return send(res, 200, f.buf, { 'content-type': f.type });
    }
    if (p.startsWith('sign/') && req.method === 'POST') {
      const key = p.slice(5); const [bucket, ...rest] = key.split('/'); const name = rest.join('/');
      const r = await asRole(c, tx => tx.query('select 1 from storage.objects where bucket_id = $1 and name = $2', [bucket, name]));
      if (!r.rows.length) return send(res, 400, { statusCode: '404', error: 'not_found', message: 'Object not found' });
      const t = crypto.randomBytes(12).toString('hex');
      signTokens.set(t, key);
      return send(res, 200, { signedURL: `/object/sign/${key}?token=${t}` });
    }
    if (p.startsWith('sign/') && req.method === 'GET') {
      const key = p.slice(5);
      if (signTokens.get(url.searchParams.get('token')) !== key) return send(res, 400, { message: 'invalid signature' });
      const f = blobs.get(key);
      return send(res, 200, f.buf, { 'content-type': f.type });
    }
    if (req.method === 'POST' || req.method === 'PUT') {
      const [bucket, ...rest] = p.split('/'); const name = rest.join('/');
      let buf = body, type = req.headers['content-type'] || 'application/octet-stream';
      if (/multipart\/form-data/.test(type)) {
        const fd = await new Request(ORIGIN + req.url, { method: 'POST', headers: { 'content-type': type }, body }).formData();
        for (const [, v] of fd) if (typeof v !== 'string') { buf = Buffer.from(await v.arrayBuffer()); type = v.type || 'application/octet-stream'; }
      }
      const b = (await serial(() => db.query('select * from storage.buckets where id = $1', [bucket]))).rows[0];
      if (!b) return send(res, 400, { statusCode: '404', error: 'Bucket not found', message: 'Bucket not found' });
      if (b.file_size_limit && buf.length > Number(b.file_size_limit)) return send(res, 413, { statusCode: '413', error: 'Payload too large', message: 'The object exceeded the maximum allowed size' });
      if (b.allowed_mime_types && !b.allowed_mime_types.includes(type)) return send(res, 415, { statusCode: '415', error: 'invalid_mime_type', message: `mime type ${type} is not supported` });
      await asRole(c, tx => tx.query(`insert into storage.objects (bucket_id, name, owner, metadata) values ($1, $2, $3, $4)`,
        [bucket, name, c.sub || null, JSON.stringify({ size: buf.length, mimetype: type })]));
      blobs.set(`${bucket}/${name}`, { buf, type });
      return send(res, 200, { Key: `${bucket}/${name}`, Id: crypto.randomUUID() });
    }
  } catch (e) {
    if (e.code === '23505') return send(res, 400, { statusCode: '409', error: 'Duplicate', message: 'The resource already exists' });
    if (/row-level security/.test(e.message)) return send(res, 400, { statusCode: '403', error: 'Unauthorized', message: 'new row violates row-level security policy' });
    return send(res, 400, { statusCode: '400', error: 'error', message: e.message });
  }
  send(res, 404, { message: 'not found' });
}

// ---------- static + test hooks ----------
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.json': 'application/json' };
http.createServer(async (req, res) => {
  const url = new URL(req.url, ORIGIN);
  const body = await readBody(req);
  try {
    if (url.pathname.startsWith('/auth/v1/')) return await auth(req, res, url, body);
    if (url.pathname.startsWith('/rest/v1/')) return await rest(req, res, url, body);
    if (url.pathname.startsWith('/storage/v1/object/')) return await storage(req, res, url, body);
    if (url.pathname === '/__test/sql') {
      const { sql, params } = JSON.parse(body);
      const r = await serial(() => db.query(sql, params || []));
      return send(res, 200, r.rows);
    }
    if (url.pathname === '/config.js') {
      return send(res, 200, Buffer.from(`window.EXPLORA_CONFIG = ${JSON.stringify({ supabaseUrl: ORIGIN, supabaseAnonKey: ANON, googleAuth: false })};`), { 'content-type': 'text/javascript' });
    }
    let f = path.join(WEB, decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname));
    if (!f.startsWith(WEB) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) return send(res, 404, { message: 'not found' });
    send(res, 200, fs.readFileSync(f), { 'content-type': MIME[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-store' });
  } catch (e) {
    console.error(e);
    send(res, 500, { message: e.message });
  }
}).listen(PORT, '127.0.0.1', () => console.log('mock supabase + site on ' + ORIGIN));
