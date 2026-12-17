-- Run once in Supabase: SQL Editor -> New query -> paste everything -> Run.

-- Each user's portfolio (one row per user), stored as JSON.
create table if not exists public.portfolios (
  user_id uuid primary key references auth.users (id) on delete cascade,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

-- Personal app (3.23.0): one account, created in Authentication -> Users (sign-ups off). The old profiles table
-- (username + admin/user role) is no longer used; after exporting your data you may remove it:
--   drop table if exists public.profiles;

-- Row Level Security: only the signed-in account can read/write its rows.
alter table public.portfolios enable row level security;

drop policy if exists "portfolio_select_own" on public.portfolios;
drop policy if exists "portfolio_insert_own" on public.portfolios;
drop policy if exists "portfolio_update_own" on public.portfolios;
create policy "portfolio_select_own" on public.portfolios for select using (auth.uid() = user_id);
create policy "portfolio_insert_own" on public.portfolios for insert with check (auth.uid() = user_id);
create policy "portfolio_update_own" on public.portfolios for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- ===== Trieu's Note › Notes (added 11/2026; 2.3.0: archive, trash, tags). Safe to re-run,
-- works whether the table is new or was created by 2.0.0 (adds missing columns). =====
create table if not exists public.notes (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null default '',
  body text not null default '',
  pinned boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.notes add column if not exists archived boolean not null default false;
alter table public.notes add column if not exists deleted_at timestamptz;          -- not null = in the trash
alter table public.notes add column if not exists tags text[] not null default '{}';
create index if not exists notes_user_updated on public.notes (user_id, updated_at desc);
alter table public.notes enable row level security;

drop policy if exists "notes_select_own" on public.notes;
drop policy if exists "notes_insert_own" on public.notes;
drop policy if exists "notes_update_own" on public.notes;
drop policy if exists "notes_delete_own" on public.notes;
create policy "notes_select_own" on public.notes for select using (auth.uid() = user_id);
create policy "notes_insert_own" on public.notes for insert with check (auth.uid() = user_id);
create policy "notes_update_own" on public.notes for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "notes_delete_own" on public.notes for delete using (auth.uid() = user_id);

-- ===== Trieu's Note › Rounds (added 2.12.0; table name kept from the old app name "ttba"). One row per case, data = the whole case
-- (segments, summary, review flags; plus the special row __ward with the room layout). Owner-only access (RLS). Safe to re-run. =====
create table if not exists public.ttba_cases (
  id text primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  data jsonb not null,
  updated_at timestamptz not null default now()
);
create index if not exists ttba_cases_user on public.ttba_cases (user_id, updated_at desc);
alter table public.ttba_cases enable row level security;

drop policy if exists "ttba_select_own" on public.ttba_cases;
drop policy if exists "ttba_insert_own" on public.ttba_cases;
drop policy if exists "ttba_update_own" on public.ttba_cases;
drop policy if exists "ttba_delete_own" on public.ttba_cases;
create policy "ttba_select_own" on public.ttba_cases for select using (auth.uid() = user_id);
create policy "ttba_insert_own" on public.ttba_cases for insert with check (auth.uid() = user_id);
create policy "ttba_update_own" on public.ttba_cases for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "ttba_delete_own" on public.ttba_cases for delete using (auth.uid() = user_id);
