-- AethexFlow AI ONLY. Do not reuse this schema for Aethex Council.
-- Run in your private Supabase project's SQL editor, then verify grants.
create extension if not exists pgcrypto;

create table if not exists public.aethex_memory (
  id uuid primary key default gen_random_uuid(),
  scope text not null check (scope in ('core','user')),
  owner_id uuid,
  project_id text not null default '' check (char_length(project_id) <= 80),
  kind text not null check (kind in ('policy','preference','fact','project','lesson','procedure','summary')),
  status text not null default 'candidate' check (status in ('candidate','trusted','archived','rejected')),
  visibility text not null default 'private' check (visibility in ('private','public-ai')),
  source_kind text not null default 'user-explicit',
  source_ref text not null default '',
  source_date date,
  verified_by text,
  verified_at timestamptz,
  valid_until timestamptz,
  search_terms text[] not null default '{}',
  fingerprint text not null unique,
  payload_ciphertext text not null,
  payload_iv text not null,
  version integer not null default 1 check (version >= 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint correct_memory_owner check (
    (scope='core' and owner_id is null) or (scope='user' and owner_id is not null)
  ),
  constraint trusted_memory_provenance check (
    status <> 'trusted' or (verified_by is not null and verified_at is not null)
  ),
  constraint no_user_public_memory check (scope='core' or visibility='private')
);
create index if not exists aethex_memory_owner_status on public.aethex_memory(scope,owner_id,status,updated_at desc);
create index if not exists aethex_memory_search_terms on public.aethex_memory using gin(search_terms);

create table if not exists public.aethex_memory_versions (
  snapshot_id uuid primary key default gen_random_uuid(),
  memory_id uuid not null references public.aethex_memory(id) on delete cascade,
  version integer not null,
  payload_ciphertext text not null,
  payload_iv text not null,
  kind text not null,
  status text not null,
  visibility text not null,
  source_kind text not null,
  source_ref text not null,
  source_date date,
  verified_by text,
  verified_at timestamptz,
  valid_until timestamptz,
  changed_at timestamptz not null default now(),
  unique(memory_id,version)
);
create index if not exists aethex_versions_lookup on public.aethex_memory_versions(memory_id,version desc);

create table if not exists public.aethex_memory_audit (
  audit_id bigint generated always as identity primary key,
  memory_id uuid not null,
  scope text not null,
  actor_scope text not null,
  action text not null,
  version integer,
  occurred_at timestamptz not null default now()
);
create index if not exists aethex_memory_audit_id on public.aethex_memory_audit(memory_id,occurred_at desc);

-- Trigger writes version history and audit in the SAME transaction as the row edit.
create or replace function public.aethex_memory_record_change()
returns trigger language plpgsql set search_path = '' as $$
begin
 if TG_OP='INSERT' then
   insert into public.aethex_memory_audit(memory_id,scope,actor_scope,action,version)
   values (new.id,new.scope,coalesce(nullif(current_setting('request.jwt.claim.role',true),''),'server'),'insert',new.version);
   return new;
 elsif TG_OP='UPDATE' then
   -- Identifiers/scope/owner never change: no cross-user reassignment.
   if new.id is distinct from old.id or new.scope is distinct from old.scope
      or new.owner_id is distinct from old.owner_id or new.created_at is distinct from old.created_at then
     raise exception 'memory ownership/identity cannot be changed';
   end if;
   new.version := old.version+1;
   new.updated_at := now();
   insert into public.aethex_memory_versions
   (memory_id,version,payload_ciphertext,payload_iv,kind,status,visibility,source_kind,source_ref,source_date,verified_by,verified_at,valid_until)
   values(old.id,old.version,old.payload_ciphertext,old.payload_iv,old.kind,old.status,old.visibility,old.source_kind,old.source_ref,old.source_date,old.verified_by,old.verified_at,old.valid_until);
   insert into public.aethex_memory_audit(memory_id,scope,actor_scope,action,version)
   values (new.id,new.scope,coalesce(nullif(current_setting('request.jwt.claim.role',true),''),'server'),'update',new.version);
   return new;
 elsif TG_OP='DELETE' then
   insert into public.aethex_memory_audit(memory_id,scope,actor_scope,action,version)
   values (old.id,old.scope,coalesce(nullif(current_setting('request.jwt.claim.role',true),''),'server'),'permanent-delete',old.version);
   return old;
 end if;
 return null;
end; $$;
drop trigger if exists aethex_memory_changes on public.aethex_memory;
create trigger aethex_memory_changes before insert or update or delete on public.aethex_memory
for each row execute function public.aethex_memory_record_change();

-- No direct access for browser publishable/anon/authenticated keys, even with guessed endpoint.
alter table public.aethex_memory enable row level security;
alter table public.aethex_memory_versions enable row level security;
alter table public.aethex_memory_audit enable row level security;
revoke all on public.aethex_memory, public.aethex_memory_versions, public.aethex_memory_audit from anon, authenticated, public;
revoke all on sequence public.aethex_memory_audit_audit_id_seq from anon, authenticated, public;
-- Data API grants must be explicit on Supabase's 2026 new-project defaults.
grant select, insert, update, delete on public.aethex_memory to service_role;
grant select, insert on public.aethex_memory_versions to service_role;
grant select, insert on public.aethex_memory_audit to service_role;
grant usage, select on sequence public.aethex_memory_audit_audit_id_seq to service_role;
-- Functions are trigger-only; do not allow direct RPC calls by untrusted roles.
revoke execute on function public.aethex_memory_record_change() from public,anon,authenticated;
grant execute on function public.aethex_memory_record_change() to service_role;

-- Expected DB checks: has_table_privilege('anon','public.aethex_memory','SELECT') = false
-- and has_table_privilege('authenticated','public.aethex_memory','UPDATE') = false.
