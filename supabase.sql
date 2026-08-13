-- LOST AT SEA - Supabase setup
-- Run this entire script in Supabase SQL Editor.
-- Then enable Anonymous Sign-Ins and Email/Password in Authentication > Providers.

create extension if not exists pgcrypto;

create table if not exists public.sessions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  name text not null default 'Lost at Sea',
  code text not null unique check (code ~ '^[A-Z0-9]{6}$'),
  status text not null default 'round1' check (status in ('round1','round2','results','closed')),
  created_at timestamptz not null default now()
);

create table if not exists public.participants (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  session_id uuid not null references public.sessions(id) on delete cascade,
  display_name text not null,
  created_at timestamptz not null default now(),
  unique(user_id, session_id)
);

create table if not exists public.responses (
  id uuid primary key default gen_random_uuid(),
  participant_id uuid not null references public.participants(id) on delete cascade,
  round integer not null check (round in (1,2)),
  rankings jsonb not null,
  total_error integer not null check (total_error >= 0 and total_error <= 98),
  score numeric(5,2) not null check (score >= 0 and score <= 100),
  submitted_at timestamptz not null default now(),
  unique(participant_id, round)
);

create index if not exists sessions_code_idx on public.sessions(code);
create index if not exists participants_session_idx on public.participants(session_id);
create index if not exists responses_participant_idx on public.responses(participant_id);

alter table public.sessions enable row level security;
alter table public.participants enable row level security;
alter table public.responses enable row level security;

-- Sessions: logged-in facilitators can create their own sessions.
drop policy if exists "owners create sessions" on public.sessions;
create policy "owners create sessions"
on public.sessions for insert
to authenticated
with check (owner_id = auth.uid() and coalesce((auth.jwt()->>'is_anonymous')::boolean, false) = false);

-- Facilitators can read/update their own sessions.
drop policy if exists "owners manage sessions" on public.sessions;
create policy "owners manage sessions"
on public.sessions for select
to authenticated
using (owner_id = auth.uid() and coalesce((auth.jwt()->>'is_anonymous')::boolean, false) = false);

drop policy if exists "owners update sessions" on public.sessions;
create policy "owners update sessions"
on public.sessions for update
to authenticated
using (owner_id = auth.uid() and coalesce((auth.jwt()->>'is_anonymous')::boolean, false) = false)
with check (owner_id = auth.uid() and coalesce((auth.jwt()->>'is_anonymous')::boolean, false) = false);

-- Participants need to find an active session by code.
-- This intentionally exposes only session metadata, not responses.
drop policy if exists "authenticated users can find sessions" on public.sessions;
create policy "authenticated users can find sessions"
on public.sessions for select
to authenticated
using (status <> 'closed');

-- Participants can create their own participant row.
drop policy if exists "participants create self" on public.participants;
create policy "participants create self"
on public.participants for insert
to authenticated
with check (user_id = auth.uid() and coalesce((auth.jwt()->>'is_anonymous')::boolean, false) = true);

drop policy if exists "participants read self" on public.participants;
create policy "participants read self"
on public.participants for select
to authenticated
using (user_id = auth.uid());

-- Facilitators can read participants in sessions they own.
drop policy if exists "owners read participants" on public.participants;
create policy "owners read participants"
on public.participants for select
to authenticated
using (
  coalesce((auth.jwt()->>'is_anonymous')::boolean, false) = false
  and exists (
    select 1 from public.sessions s
    where s.id = participants.session_id
      and s.owner_id = auth.uid()
  )
);

-- Responses: participant can insert/update their own.
drop policy if exists "participants write own responses" on public.responses;
create policy "participants write own responses"
on public.responses for insert
to authenticated
with check (
  exists (
    select 1 from public.participants p
    where p.id = responses.participant_id
      and p.user_id = auth.uid()
  )
);

drop policy if exists "participants update own responses" on public.responses;
create policy "participants update own responses"
on public.responses for update
to authenticated
using (
  exists (
    select 1 from public.participants p
    where p.id = responses.participant_id
      and p.user_id = auth.uid()
  )
)
with check (
  exists (
    select 1 from public.participants p
    where p.id = responses.participant_id
      and p.user_id = auth.uid()
  )
);

drop policy if exists "participants read own responses" on public.responses;
create policy "participants read own responses"
on public.responses for select
to authenticated
using (
  exists (
    select 1 from public.participants p
    where p.id = responses.participant_id
      and p.user_id = auth.uid()
  )
);

-- Facilitators can read responses belonging to their sessions.
drop policy if exists "owners read responses" on public.responses;
create policy "owners read responses"
on public.responses for select
to authenticated
using (
  coalesce((auth.jwt()->>'is_anonymous')::boolean, false) = false
  and exists (
    select 1
    from public.participants p
    join public.sessions s on s.id = p.session_id
    where p.id = responses.participant_id
      and s.owner_id = auth.uid()
  )
);
