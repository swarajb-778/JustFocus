-- ============================================================================
-- JustFocus — Supabase PostgreSQL Schema, RLS, Storage & Realtime
-- Clean-room full-stack replication of Flocus v2.6 (all features unlocked)
--
-- Hardened per Supabase & Postgres Best Practices:
--   - RLS enabled on every public table
--   - Explicit TO authenticated / TO anon, authenticated clauses (no auth.role())
--   - (select auth.uid()) initPlan caching on all policies
--   - Immutable search_path = '' on all trigger functions
--   - Storage bucket `custom-themes` with SELECT + INSERT + UPDATE + DELETE RLS
--   - Realtime publication enabled for `public.rooms` and `public.active_timers`
-- ============================================================================

-- Extensions
create extension if not exists "pgcrypto";

-- Shared updated_at trigger helper (immutable search_path)
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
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
  to authenticated
  using ((select auth.uid()) = id);

drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own"
  on public.profiles
  for insert
  to authenticated
  with check ((select auth.uid()) = id);

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own"
  on public.profiles
  for update
  to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- Automatically provision a profile row on signup (trigger-only SECURITY DEFINER)
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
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

revoke execute on function public.handle_new_user() from public, anon, authenticated;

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
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "user_settings_insert_own" on public.user_settings;
create policy "user_settings_insert_own"
  on public.user_settings
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "user_settings_update_own" on public.user_settings;
create policy "user_settings_update_own"
  on public.user_settings
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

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
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "tasks_insert_own" on public.tasks;
create policy "tasks_insert_own"
  on public.tasks
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "tasks_update_own" on public.tasks;
create policy "tasks_update_own"
  on public.tasks
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "tasks_delete_own" on public.tasks;
create policy "tasks_delete_own"
  on public.tasks
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- ============================================================================
-- 4. FOCUS STATS (Timer completions, partial credit upserts, task completions)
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
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "focus_stats_insert_own" on public.focus_stats;
create policy "focus_stats_insert_own"
  on public.focus_stats
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "focus_stats_update_own" on public.focus_stats;
create policy "focus_stats_update_own"
  on public.focus_stats
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "focus_stats_delete_own" on public.focus_stats;
create policy "focus_stats_delete_own"
  on public.focus_stats
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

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
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "focus_sessions_insert_own" on public.focus_sessions;
create policy "focus_sessions_insert_own"
  on public.focus_sessions
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "focus_sessions_update_own" on public.focus_sessions;
create policy "focus_sessions_update_own"
  on public.focus_sessions
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "focus_sessions_delete_own" on public.focus_sessions;
create policy "focus_sessions_delete_own"
  on public.focus_sessions
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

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
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "streaks_insert_own" on public.streaks;
create policy "streaks_insert_own"
  on public.streaks
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "streaks_update_own" on public.streaks;
create policy "streaks_update_own"
  on public.streaks
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop trigger if exists trg_streaks_updated_at on public.streaks;
create trigger trg_streaks_updated_at
  before update on public.streaks
  for each row execute function public.set_updated_at();

-- ============================================================================
-- 7. ACTIVE TIMERS (The one timer an account's devices show together)
-- ============================================================================
create table if not exists public.active_timers (
  user_id uuid primary key references auth.users (id) on delete cascade,
  timer jsonb not null check (octet_length(timer::text) <= 262144),
  updated_at timestamptz not null default now()
);

alter table public.active_timers enable row level security;

-- Granted here instead of below, so that existing projects can run this section alone
revoke all on public.active_timers from anon, authenticated;
grant select, insert, update on public.active_timers to authenticated;
grant all on public.active_timers to service_role;

drop policy if exists "active_timers_select_own" on public.active_timers;
create policy "active_timers_select_own"
  on public.active_timers
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "active_timers_insert_own" on public.active_timers;
create policy "active_timers_insert_own"
  on public.active_timers
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "active_timers_update_own" on public.active_timers;
create policy "active_timers_update_own"
  on public.active_timers
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop trigger if exists trg_active_timers_updated_at on public.active_timers;
create trigger trg_active_timers_updated_at
  before update on public.active_timers
  for each row execute function public.set_updated_at();

-- Tells the other devices right away; row level security applies here as well
do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'active_timers'
  ) then
    alter publication supabase_realtime add table public.active_timers;
  end if;
end;
$$;

-- ============================================================================
-- 8. PRESETS (/p/:id — Share Your Setup snapshots)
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

-- Presets are link-only: visitors read them by ID through the Next.js API
-- (service_role). A public policy would let anyone list every link.
drop policy if exists "presets_select_public" on public.presets;
drop policy if exists "presets_select_owner" on public.presets;
create policy "presets_select_owner"
  on public.presets
  for select
  to authenticated
  using ((select auth.uid()) = owner_id);

-- Authenticated users can manage their own presets; guest creation routes
-- through server-side Next.js API routes using service_role.
drop policy if exists "presets_insert_owner" on public.presets;
create policy "presets_insert_owner"
  on public.presets
  for insert
  to authenticated
  with check ((select auth.uid()) = owner_id);

drop policy if exists "presets_update_owner" on public.presets;
create policy "presets_update_owner"
  on public.presets
  for update
  to authenticated
  using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);

drop policy if exists "presets_delete_owner" on public.presets;
create policy "presets_delete_owner"
  on public.presets
  for delete
  to authenticated
  using ((select auth.uid()) = owner_id);

drop trigger if exists trg_presets_updated_at on public.presets;
create trigger trg_presets_updated_at
  before update on public.presets
  for each row execute function public.set_updated_at();

-- ============================================================================
-- 9. ROOMS (/r/:id — Shared Timer Rooms "Focus together")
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

-- Rooms are link-only: guests read them by ID through the Next.js API
-- (service_role). A public policy would let anyone list every open room.
drop policy if exists "rooms_select_public" on public.rooms;
drop policy if exists "rooms_select_host" on public.rooms;
create policy "rooms_select_host"
  on public.rooms
  for select
  to authenticated
  using ((select auth.uid()) = host_id);

drop policy if exists "rooms_insert_host" on public.rooms;
create policy "rooms_insert_host"
  on public.rooms
  for insert
  to authenticated
  with check ((select auth.uid()) = host_id);

drop policy if exists "rooms_update_host" on public.rooms;
create policy "rooms_update_host"
  on public.rooms
  for update
  to authenticated
  using ((select auth.uid()) = host_id)
  with check ((select auth.uid()) = host_id);

drop policy if exists "rooms_delete_host" on public.rooms;
create policy "rooms_delete_host"
  on public.rooms
  for delete
  to authenticated
  using ((select auth.uid()) = host_id);

drop trigger if exists trg_rooms_updated_at on public.rooms;
create trigger trg_rooms_updated_at
  before update on public.rooms
  for each row execute function public.set_updated_at();

-- Enable Supabase Realtime publication for shared rooms
do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'rooms'
  ) then
    alter publication supabase_realtime add table public.rooms;
  end if;
end;
$$;

-- ============================================================================
-- 10. EXPLICIT DATA API GRANTS
-- ============================================================================
grant usage on schema public to anon, authenticated, service_role;

revoke select on public.presets, public.rooms from anon;

grant select, insert, update, delete on
  public.profiles,
  public.user_settings,
  public.tasks,
  public.focus_stats,
  public.focus_sessions,
  public.streaks,
  public.presets,
  public.rooms
to authenticated;

grant all on
  public.profiles,
  public.user_settings,
  public.tasks,
  public.focus_stats,
  public.focus_sessions,
  public.streaks,
  public.presets,
  public.rooms
to service_role;

-- ============================================================================
-- 11. STORAGE BUCKET: custom-themes (Cloud Wallpaper Uploads, 5 MB max)
-- ============================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'custom-themes',
  'custom-themes',
  false,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp', 'image/heic']
)
on conflict (id) do nothing;

drop policy if exists "custom_themes_select_own" on storage.objects;
create policy "custom_themes_select_own"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'custom-themes'
    and (select auth.uid())::text = (storage.foldername(name))[1]
  );

drop policy if exists "custom_themes_insert_own" on storage.objects;
create policy "custom_themes_insert_own"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'custom-themes'
    and (select auth.uid())::text = (storage.foldername(name))[1]
  );

drop policy if exists "custom_themes_update_own" on storage.objects;
create policy "custom_themes_update_own"
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'custom-themes'
    and (select auth.uid())::text = (storage.foldername(name))[1]
  )
  with check (
    bucket_id = 'custom-themes'
    and (select auth.uid())::text = (storage.foldername(name))[1]
  );

drop policy if exists "custom_themes_delete_own" on storage.objects;
create policy "custom_themes_delete_own"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'custom-themes'
    and (select auth.uid())::text = (storage.foldername(name))[1]
  );
