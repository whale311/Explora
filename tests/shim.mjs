// Minimal stand-in for the parts of Supabase that Explora's migrations use:
// roles, auth.users + auth.uid(), storage.buckets/objects + helper functions.
import { PGlite } from '@electric-sql/pglite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const SHIM = `
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
grant anon, authenticated, service_role to postgres;

create schema auth;
create table auth.users (
  id uuid primary key default gen_random_uuid(),
  email text unique,
  encrypted_password text,
  raw_user_meta_data jsonb not null default '{}',
  email_confirmed_at timestamptz,
  created_at timestamptz not null default now()
);
create function auth.uid() returns uuid language sql stable as
  $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create function auth.role() returns text language sql stable as
  $$ select nullif(current_setting('request.jwt.claim.role', true), '') $$;
grant usage on schema auth to anon, authenticated, service_role;
grant execute on all functions in schema auth to anon, authenticated, service_role;

create schema storage;
create table storage.buckets (
  id text primary key, name text not null, public boolean default false,
  file_size_limit bigint, allowed_mime_types text[]
);
create table storage.objects (
  id uuid primary key default gen_random_uuid(),
  bucket_id text references storage.buckets(id),
  name text not null,
  owner uuid,
  metadata jsonb,
  created_at timestamptz default now(),
  unique (bucket_id, name)
);
alter table storage.objects enable row level security;
create function storage.foldername(name text) returns text[] language plpgsql immutable as $$
declare _parts text[];
begin
  select string_to_array(name, '/') into _parts;
  return _parts[1:array_length(_parts,1)-1];
end $$;
create function storage.extension(name text) returns text language plpgsql immutable as $$
declare _parts text[]; _filename text;
begin
  select string_to_array(name, '/') into _parts;
  select _parts[array_length(_parts,1)] into _filename;
  return reverse(split_part(reverse(_filename), '.', 1));
end $$;
grant usage on schema storage to anon, authenticated, service_role;
grant select, insert on storage.objects to anon, authenticated;
grant select on storage.buckets to anon, authenticated;
grant all on storage.objects, storage.buckets to service_role;
grant execute on all functions in schema storage to anon, authenticated, service_role;
-- mimic Supabase: tables in public are granted to the API roles by default
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
grant usage on schema public to service_role;
`;

// before: only apply migrations whose file name sorts before this string
// (to test upgrading a database that already has data).
export async function makeDb({ seed = true, before = null } = {}) {
  const db = new PGlite();
  await db.exec(SHIM);
  const dir = path.join(ROOT, 'supabase', 'migrations');
  for (const f of fs.readdirSync(dir).sort()) {
    if (before && f >= before) continue;
    await applyMigration(db, f);
  }
  await db.exec('grant all on all tables in schema public to service_role; grant usage on schema public to service_role;');
  if (seed) await db.exec(fs.readFileSync(path.join(ROOT, 'supabase', 'seed.sql'), 'utf8'));
  return db;
}

export async function applyMigration(db, file) {
  const sql = fs.readFileSync(path.join(ROOT, 'supabase', 'migrations', file), 'utf8');
  // the SQL Editor runs a pasted file as one transaction: all or nothing
  try { await db.exec(`begin;\n${sql}\ncommit;`); }
  catch (e) { await db.exec('rollback').catch(() => {}); throw new Error(`migration ${file}: ${e.message}`); }
}

// Run fn as a given role/user inside one transaction, like PostgREST does.
export async function as(db, who, fn) {
  return db.transaction(async tx => {
    const role = who === 'anon' ? 'anon' : who === 'service' ? 'service_role' : 'authenticated';
    await tx.exec(`set local role ${role}`);
    await tx.query(`select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claim.role', $2, true)`,
      [who && who.id ? who.id : '', role]);
    return fn(tx);
  });
}

export async function createUser(db, email, name = '', confirmed = true) {
  const r = await db.query(
    `insert into auth.users (email, raw_user_meta_data, email_confirmed_at) values ($1, $2, $3) returning id`,
    [email, JSON.stringify({ full_name: name }), confirmed ? new Date().toISOString() : null]);
  return { id: r.rows[0].id, email };
}
