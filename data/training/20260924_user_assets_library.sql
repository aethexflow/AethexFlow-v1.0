-- AethexFlow private per-account Library bucket
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'user_assets',
  'user_assets',
  false,
  2097152,
  array['text/plain','text/markdown','text/csv','application/csv','application/json']
)
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;
