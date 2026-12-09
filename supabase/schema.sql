-- ============================================================================
-- JustFocus — Supabase PostgreSQL Schema & Row-Level Security (RLS)
-- Clean-room full-stack replication of Flocus v2.6 (all features unlocked)
--
-- Usage:
--   Run this file in the Supabase SQL Editor or via `supabase db push`.
--   When Supabase env vars are omitted, JustFocus automatically runs 100%
--   offline/local-first using localStorage + IndexedDB.
-- ============================================================================

-- Extensions
create extension if not exists "pgcrypto";

-- Shared updated_at trigger helper
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ============================================================================
-- 1. PROFILES
-- ============================================================================
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text,
  first_name text,
  last_name text,
  dashboard_name text,
  timezone text not null default 'UTC',
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own"
  on public.profiles
  for select
  using (auth.uid() = id);

drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own"
  on public.profiles
  for insert
  with check (auth.uid() = id);

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own"
  on public.profiles
  for update
  using (auth.uid() = id)
  with check (auth.uid() = id);

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- Automatically provision a profile row on signup
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, first_name, dashboard_name)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'first_name', new.raw_user_meta_data ->> 'full_name'),
    coalesce(new.raw_user_meta_data ->> 'dashboard_name', new.raw_user_meta_data ->> 'first_name')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ============================================================================
-- 2. USER SETTINGS
-- ============================================================================
create table if not exists public.user_settings (
  user_id uuid primary key references auth.users (id) on delete cascade,
  settings jsonb not null default '{}'::jsonb,
  app_version text not null default '2.6',
  updated_at timestamptz not null default now()
);

alter table public.user_settings enable row level security;

drop policy if exists "user_settings_select_own" on public.user_settings;
create policy "user_settings_select_own"
  on public.user_settings
  for select
  using (auth.uid() = user_id);

drop policy if exists "user_settings_insert_own" on public.user_settings;
create policy "user_settings_insert_own"
  on public.user_settings
  for insert
  with check (auth.uid() = user_id);

drop policy if exists "user_settings_update_own" on public.user_settings;
create policy "user_settings_update_own"
  on public.user_settings
  for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop trigger if exists trg_user_settings_updated_at on public.user_settings;
create trigger trg_user_settings_updated_at
  before update on public.user_settings
  for each row execute function public.set_updated_at();

-- ============================================================================
-- 3. TASKS (Focus Priorities + Subtasks + Later section)
-- ============================================================================
create table if not exists public.tasks (
  ulid text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null default '',
  emoji text not null default '',
  tag_color text,
  duration_sec integer not null default 900 check (duration_sec >= 0 and duration_sec <= 86400),
  completed boolean not null default false,
  sort_order integer not null default 0,
  parent_ulid text references public.tasks (ulid) on delete cascade,
  later boolean not null default false,
  updated_at bigint not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_tasks_user_order
  on public.tasks (user_id, later, sort_order);

create index if not exists idx_tasks_parent
  on public.tasks (parent_ulid)
  where parent_ulid is not null;

alter table public.tasks enable row level security;

drop policy if exists "tasks_select_own" on public.tasks;
create policy "tasks_select_own"
  on public.tasks
  for select
  using (auth.uid() = user_id);

drop policy if exists "tasks_insert_own" on public.tasks;
create policy "tasks_insert_own"
  on public.tasks
  for insert
  with check (auth.uid() = user_id);

drop policy if exists "tasks_update_own" on public.tasks;
create policy "tasks_update_own"
  on public.tasks
  for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "tasks_delete_own" on public.tasks;
create policy "tasks_delete_own"
  on public.tasks
  for delete
  using (auth.uid() = user_id);

-- ============================================================================
-- 4. FOCUS STATS (Timer completions, partial credit, task completions)
-- ============================================================================
create table if not exists public.focus_stats (
  id text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  date text not null,
  timestamp_ms bigint not null,
  duration integer not null default 0 check (duration >= 0),
  expected integer,
  type text not null check (
    type in ('pomodoro', 'shortBreak', 'longBreak', 'countdown', 'stopwatch', 'taskEta', 'tasks')
  ),
  stat_data jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_focus_stats_user_date
  on public.focus_stats (user_id, date desc);

create index if not exists idx_focus_stats_user_timestamp
  on public.focus_stats (user_id, timestamp_ms desc);

alter table public.focus_stats enable row level security;

drop policy if exists "focus_stats_select_own" on public.focus_stats;
create policy "focus_stats_select_own"
  on public.focus_stats
  for select
  using (auth.uid() = user_id);

drop policy if exists "focus_stats_insert_own" on public.focus_stats;
create policy "focus_stats_insert_own"
  on public.focus_stats
  for insert
  with check (auth.uid() = user_id);

drop policy if exists "focus_stats_delete_own" on public.focus_stats;
create policy "focus_stats_delete_own"
  on public.focus_stats
  for delete
  using (auth.uid() = user_id);

-- ============================================================================
-- 5. FOCUS SESSIONS (Grouped multi-block sessions + post-session rating)
-- ============================================================================
create table if not exists public.focus_sessions (
  id text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  started_at bigint not null,
  ended_at bigint not null,
  focus_seconds integer not null default 0 check (focus_seconds >= 0),
  break_seconds integer not null default 0 check (break_seconds >= 0),
  timers_completed integer not null default 0 check (timers_completed >= 0),
  tasks_completed integer not null default 0 check (tasks_completed >= 0),
  end_reason text not null check (end_reason in ('manual', 'idle')),
  rating smallint check (rating is null or (rating >= 1 and rating <= 5)),
  created_at timestamptz not null default now()
);

create index if not exists idx_focus_sessions_user_ended
  on public.focus_sessions (user_id, ended_at desc);

alter table public.focus_sessions enable row level security;

drop policy if exists "focus_sessions_select_own" on public.focus_sessions;
create policy "focus_sessions_select_own"
  on public.focus_sessions
  for select
  using (auth.uid() = user_id);

drop policy if exists "focus_sessions_insert_own" on public.focus_sessions;
create policy "focus_sessions_insert_own"
  on public.focus_sessions
  for insert
  with check (auth.uid() = user_id);

drop policy if exists "focus_sessions_update_own" on public.focus_sessions;
create policy "focus_sessions_update_own"
  on public.focus_sessions
  for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "focus_sessions_delete_own" on public.focus_sessions;
create policy "focus_sessions_delete_own"
  on public.focus_sessions
  for delete
  using (auth.uid() = user_id);

-- ============================================================================
-- 6. STREAKS
-- ============================================================================
create table if not exists public.streaks (
  user_id uuid primary key references auth.users (id) on delete cascade,
  current_streak integer not null default 0 check (current_streak >= 0),
  longest_streak integer not null default 0 check (longest_streak >= 0),
  last_active_date text,
  updated_at timestamptz not null default now()
);

alter table public.streaks enable row level security;

drop policy if exists "streaks_select_own" on public.streaks;
create policy "streaks_select_own"
  on public.streaks
  for select
  using (auth.uid() = user_id);

drop policy if exists "streaks_insert_own" on public.streaks;
create policy "streaks_insert_own"
  on public.streaks
  for insert
  with check (auth.uid() = user_id);

drop policy if exists "streaks_update_own" on public.streaks;
create policy "streaks_update_own"
  on public.streaks
  for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop trigger if exists trg_streaks_updated_at on public.streaks;
create trigger trg_streaks_updated_at
  before update on public.streaks
  for each row execute function public.set_updated_at();

-- ============================================================================
-- 7. PRESETS (/p/:id — Share Your Setup snapshots)
-- ============================================================================
create table if not exists public.presets (
  id text primary key,
  owner_id uuid references auth.users (id) on delete set null,
  name text not null default 'Shared Setup',
  groups text[] not null default '{}',
  options jsonb not null default '{}'::jsonb,
  open_count integer not null default 0 check (open_count >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_presets_owner
  on public.presets (owner_id)
  where owner_id is not null;

alter table public.presets enable row level security;

-- Presets are shareable links: anyone with the link ID can read
drop policy if exists "presets_select_public" on public.presets;
create policy "presets_select_public"
  on public.presets
  for select
  using (true);

drop policy if exists "presets_insert_owner" on public.presets;
create policy "presets_insert_owner"
  on public.presets
  for insert
  with check (auth.uid() = owner_id or owner_id is null);

drop policy if exists "presets_update_owner" on public.presets;
create policy "presets_update_owner"
  on public.presets
  for update
  using (auth.uid() = owner_id)
  with check (auth.uid() = owner_id);

drop policy if exists "presets_delete_owner" on public.presets;
create policy "presets_delete_owner"
  on public.presets
  for delete
  using (auth.uid() = owner_id);

drop trigger if exists trg_presets_updated_at on public.presets;
create trigger trg_presets_updated_at
  before update on public.presets
  for each row execute function public.set_updated_at();

-- ============================================================================
-- 8. ROOMS (/r/:id — Shared Timer Rooms "Focus together")
-- ============================================================================
create table if not exists public.rooms (
  id text primary key,
  host_id uuid references auth.users (id) on delete set null,
  name text not null default 'Focus Room',
  mode text not null default 'pomodoro' check (
    mode in ('pomodoro', 'countdown', 'stopwatch', 'animedoro', 'fiftytwo', 'task')
  ),
  options jsonb not null default '{}'::jsonb,
  state jsonb not null default '{}'::jsonb,
  participants_count integer not null default 1 check (participants_count >= 0),
  presence jsonb not null default '{}'::jsonb,
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_rooms_host
  on public.rooms (host_id)
  where host_id is not null;

alter table public.rooms enable row level security;

-- Shared rooms are readable by link ID so guests can join for free
drop policy if exists "rooms_select_public" on public.rooms;
create policy "rooms_select_public"
  on public.rooms
  for select
  using (true);

drop policy if exists "rooms_insert_host" on public.rooms;
create policy "rooms_insert_host"
  on public.rooms
  for insert
  with check (auth.uid() = host_id or host_id is null);

drop policy if exists "rooms_update_host" on public.rooms;
create policy "rooms_update_host"
  on public.rooms
  for update
  using (auth.uid() = host_id)
  with check (auth.uid() = host_id);

drop policy if exists "rooms_delete_host" on public.rooms;
create policy "rooms_delete_host"
  on public.rooms
  for delete
  using (auth.uid() = host_id);

drop trigger if exists trg_rooms_updated_at on public.rooms;
create trigger trg_rooms_updated_at
  before update on public.rooms
  for each row execute function public.set_updated_at();

-- ============================================================================
-- 9. STORAGE BUCKET: custom-themes (Optional Cloud Wallpaper Uploads)
-- ============================================================================
-- Uncomment and run in Supabase SQL Editor if enabling cloud wallpaper sync:
--
-- insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
-- values (
--   'custom-themes',
--   'custom-themes',
--   false,
--   5242880, -- 5 MB max (matches client upload guard)
--   array['image/jpeg', 'image/png', 'image/webp', 'image/heic']
-- )
-- on conflict (id) do nothing;
--
-- create policy "custom_themes_select_own"
--   on storage.objects for select
--   using (bucket_id = 'custom-themes' and auth.uid()::text = (storage.foldername(name))[1]);
--
-- create policy "custom_themes_insert_own"
--   on storage.objects for insert
--   with check (bucket_id = 'custom-themes' and auth.uid()::text = (storage.foldername(name))[1]);
--
-- create policy "custom_themes_delete_own"
--   on storage.objects for delete
--   using (bucket_id = 'custom-themes' and auth.uid()::text = (storage.foldername(name))[1]);
