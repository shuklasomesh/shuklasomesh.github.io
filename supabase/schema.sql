-- Desk: one table, one row per captured item, private to its owner.
-- Run this once in the Supabase SQL editor.

create table if not exists public.desk_items (
  id          text primary key,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  data        jsonb not null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index if not exists desk_items_user_created on public.desk_items (user_id, created_at desc);

alter table public.desk_items enable row level security;

-- Each signed-in user can only see and change their own rows.
drop policy if exists "own rows: read"   on public.desk_items;
drop policy if exists "own rows: insert" on public.desk_items;
drop policy if exists "own rows: update" on public.desk_items;
drop policy if exists "own rows: delete" on public.desk_items;

create policy "own rows: read"   on public.desk_items for select using (user_id = auth.uid());
create policy "own rows: insert" on public.desk_items for insert with check (user_id = auth.uid());
create policy "own rows: update" on public.desk_items for update using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own rows: delete" on public.desk_items for delete using (user_id = auth.uid());
