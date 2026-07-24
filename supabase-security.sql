-- MyUB Supabase security hardening
-- Review carefully, then run in the Supabase SQL editor.
-- This does NOT replace reviewing existing policies — it adds critical guards.

-- 1) Ensure admin + ban columns exist
alter table public.profiles
  add column if not exists is_admin boolean not null default false;

alter table public.profiles
  add column if not exists is_banned boolean not null default false;

-- Promote your admin account once (replace UUID):
-- update public.profiles set is_admin = true where id = '80d10c97-c596-4739-aaa3-6dc2132e6304';

-- Helper: current user is active (authenticated + not banned)
create or replace function public.myub_is_active_user()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and coalesce(p.is_banned, false) = false
  );
$$;

create or replace function public.myub_is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and coalesce(p.is_admin, false) = true
      and coalesce(p.is_banned, false) = false
  );
$$;

-- 2) Profiles: users cannot self-promote or unban themselves
-- Drop/replace conflicting policies as needed in your project.
-- Example restrictive update policy pattern:

-- Users may update their own non-privileged fields only via a trigger or
-- by forbidding is_admin/is_banned changes from non-admins:

create or replace function public.myub_profiles_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'UPDATE' then
    if not public.myub_is_admin() then
      new.is_admin := old.is_admin;
      new.is_banned := old.is_banned;
      -- prevent student_id hijacking after signup
      if new.student_id is distinct from old.student_id then
        new.student_id := old.student_id;
      end if;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_myub_profiles_guard on public.profiles;
create trigger trg_myub_profiles_guard
before update on public.profiles
for each row execute function public.myub_profiles_guard();

-- 3) Notifications: block forged admin/ban types from normal users
-- Adjust table/column names if your schema differs.

create or replace function public.myub_notifications_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    if lower(coalesce(new.type, '')) in ('ban', 'unban', 'admin_warning', 'admin', 'broadcast')
       and not public.myub_is_admin() then
      raise exception 'Not allowed to create admin notification types';
    end if;
    if not public.myub_is_active_user() and not public.myub_is_admin() then
      raise exception 'Banned or unauthenticated users cannot insert notifications';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_myub_notifications_guard on public.notifications;
create trigger trg_myub_notifications_guard
before insert on public.notifications
for each row execute function public.myub_notifications_guard();

-- 4) Enable RLS reminders (run if not already enabled)
-- alter table public.profiles enable row level security;
-- alter table public.notifications enable row level security;
-- alter table public.courses enable row level security;
-- alter table public.messages enable row level security;
-- alter table public.friend_requests enable row level security;
-- alter table public.study_groups enable row level security;
-- alter table public.study_group_members enable row level security;
-- alter table public.announcements enable row level security;
-- alter table public.user_reports enable row level security;

-- 5) Optional: username column (app currently uses student_id / auth metadata)
-- Only run if you want a dedicated public username field:
-- alter table public.profiles add column if not exists username text;
-- create unique index if not exists profiles_username_unique
--   on public.profiles (lower(username)) where username is not null;

-- Example: only admins manage announcements
-- create policy announcements_admin_all on public.announcements
--   for all using (public.myub_is_admin()) with check (public.myub_is_admin());

-- Example: users read own notifications only
-- create policy notifications_select_own on public.notifications
--   for select using (auth.uid() = user_id and public.myub_is_active_user());

-- Example: courses only for owner
-- create policy courses_owner on public.courses
--   for all using (auth.uid() = user_id and public.myub_is_active_user())
--   with check (auth.uid() = user_id and public.myub_is_active_user());

-- 5) After applying:
-- - Test banned user cannot read/write app tables
-- - Test non-admin cannot set is_admin / insert admin notifications
-- - Test admin panel still works for is_admin = true accounts
