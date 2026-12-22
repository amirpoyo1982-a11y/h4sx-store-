-- H4SX STORE: Supabase Schema untuk Sistem Ulasan (Reviews)
-- Salin & tekan RUN dalam: Supabase Dashboard -> SQL Editor

create table if not exists public.h4sx_docs (
  collection text not null,
  id text not null,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (collection, id)
);

create index if not exists idx_h4sx_docs_collection
  on public.h4sx_docs (collection);

create index if not exists idx_h4sx_docs_collection_updated
  on public.h4sx_docs (collection, updated_at desc);

create index if not exists idx_h4sx_docs_data_gin
  on public.h4sx_docs using gin (data);

-- Kunci penuh daripada akses awam (hanya backend Vercel guna service_role / sb_secret_ boleh baca/tulis)
alter table public.h4sx_docs enable row level security;

revoke all on table public.h4sx_docs from anon, authenticated;
