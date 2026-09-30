-- AethexFlow AI ONLY. Durable, encrypted TXT knowledge. Run after 20260916_private_memory.sql.
create table if not exists public.aethex_knowledge_documents (
  id uuid primary key default gen_random_uuid(),
  scope text not null check (scope in ('core','user')),
  owner_id uuid,
  project_id text not null default '' check (char_length(project_id) <= 80),
  filename text not null,
  mime_type text not null check (mime_type = 'text/plain'),
  byte_size integer not null check (byte_size > 0 and byte_size <= 1048576),
  source_hash text not null check (source_hash ~ '^[0-9a-f]{64}$'),
  status text not null default 'candidate' check (status in ('candidate','trusted','archived','rejected')),
  visibility text not null default 'private' check (visibility in ('private','public-ai')),
  version integer not null default 1 check (version >= 1),
  source_ref text not null default '',
  search_terms text[] not null default '{}',
  verified_by text,
  verified_at timestamptz,
  payload_ciphertext text not null,
  payload_iv text not null,
  fingerprint text not null unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint knowledge_owner_scope check ((scope='core' and owner_id is null) or (scope='user' and owner_id is not null)),
  constraint knowledge_trusted_provenance check (status <> 'trusted' or (verified_by is not null and verified_at is not null))
  ,constraint knowledge_public_scope check (scope='core' or visibility='private')
);
create unique index if not exists aethex_knowledge_source_identity
  on public.aethex_knowledge_documents(scope, coalesce(owner_id, '00000000-0000-0000-0000-000000000000'::uuid), project_id, source_hash);
create index if not exists aethex_knowledge_documents_scope
  on public.aethex_knowledge_documents(scope, owner_id, project_id, status, updated_at desc);
create index if not exists aethex_knowledge_documents_search on public.aethex_knowledge_documents using gin(search_terms);

create table if not exists public.aethex_knowledge_chunks (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.aethex_knowledge_documents(id) on delete cascade,
  version integer not null,
  chunk_index integer not null check (chunk_index >= 0),
  start_char integer not null check (start_char >= 0),
  end_char integer not null check (end_char > start_char),
  content_ciphertext text not null,
  content_iv text not null,
  search_terms text[] not null default '{}',
  created_at timestamptz not null default now(),
  unique(document_id, version, chunk_index)
);
create index if not exists aethex_knowledge_chunks_lookup on public.aethex_knowledge_chunks(document_id, version, chunk_index);
create index if not exists aethex_knowledge_chunks_search on public.aethex_knowledge_chunks using gin(search_terms);

create table if not exists public.aethex_knowledge_versions (
  snapshot_id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.aethex_knowledge_documents(id) on delete cascade,
  version integer not null,
  filename text not null,
  mime_type text not null,
  byte_size integer not null,
  source_hash text not null,
  status text not null,
  source_ref text not null default '',
  verified_by text,
  verified_at timestamptz,
  payload_ciphertext text not null,
  payload_iv text not null,
  changed_at timestamptz not null default now(),
  unique(document_id, version)
);

create table if not exists public.aethex_knowledge_candidates (
  candidate_id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.aethex_knowledge_documents(id) on delete cascade,
  proposed_version integer not null,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  evidence text not null default '',
  actor_scope text not null,
  reviewed_by text,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists aethex_knowledge_candidates_review on public.aethex_knowledge_candidates(status, created_at desc);

create or replace function public.aethex_knowledge_record_change()
returns trigger language plpgsql set search_path = '' as $$
begin
 if TG_OP='UPDATE' then
   if new.id is distinct from old.id or new.scope is distinct from old.scope or
      new.owner_id is distinct from old.owner_id or new.created_at is distinct from old.created_at then
     raise exception 'knowledge ownership/identity cannot be changed';
   end if;
   new.version := old.version + 1;
   new.updated_at := now();
   insert into public.aethex_knowledge_versions
   (document_id,version,filename,mime_type,byte_size,source_hash,status,source_ref,verified_by,verified_at,payload_ciphertext,payload_iv)
   values(old.id,old.version,old.filename,old.mime_type,old.byte_size,old.source_hash,old.status,old.source_ref,old.verified_by,old.verified_at,old.payload_ciphertext,old.payload_iv);
   return new;
 end if;
 return new;
end; $$;
drop trigger if exists aethex_knowledge_changes on public.aethex_knowledge_documents;
create trigger aethex_knowledge_changes before update on public.aethex_knowledge_documents
for each row execute function public.aethex_knowledge_record_change();

alter table public.aethex_knowledge_documents enable row level security;
alter table public.aethex_knowledge_chunks enable row level security;
alter table public.aethex_knowledge_versions enable row level security;
alter table public.aethex_knowledge_candidates enable row level security;
revoke all on public.aethex_knowledge_documents, public.aethex_knowledge_chunks, public.aethex_knowledge_versions, public.aethex_knowledge_candidates from anon, authenticated, public;
grant select, insert, update, delete on public.aethex_knowledge_documents to service_role;
grant select, insert, update, delete on public.aethex_knowledge_chunks to service_role;
grant select, insert on public.aethex_knowledge_versions to service_role;
grant select, insert, update on public.aethex_knowledge_candidates to service_role;
revoke execute on function public.aethex_knowledge_record_change() from public, anon, authenticated;
grant execute on function public.aethex_knowledge_record_change() to service_role;
