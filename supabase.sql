-- LOST AT SEA V2 — Supabase setup
-- Run this whole script in Supabase SQL Editor.
-- Then enable Authentication > Providers > Email and Anonymous Sign-Ins.
-- For the simplest facilitator setup, you may turn OFF Confirm email while testing.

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
  display_name text not null check (char_length(display_name) between 1 and 40),
  created_at timestamptz not null default now(),
  unique(user_id, session_id)
);

create table if not exists public.responses (
  id uuid primary key default gen_random_uuid(),
  participant_id uuid not null references public.participants(id) on delete cascade,
  round integer not null check (round in (1,2)),
  rankings jsonb not null,
  total_error integer not null check (total_error between 0 and 98),
  score numeric(5,2) not null check (score between 0 and 100),
  submitted_at timestamptz not null default now(),
  unique(participant_id, round)
);

create index if not exists sessions_code_idx on public.sessions(code);
create index if not exists participants_session_idx on public.participants(session_id);
create index if not exists responses_participant_idx on public.responses(participant_id);

alter table public.sessions enable row level security;
alter table public.participants enable row level security;
alter table public.responses enable row level security;

-- Remove older policies if this script is being run over V1.
drop policy if exists "owners create sessions" on public.sessions;
drop policy if exists "owners manage sessions" on public.sessions;
drop policy if exists "owners update sessions" on public.sessions;
drop policy if exists "authenticated users can find sessions" on public.sessions;
drop policy if exists "participants create self" on public.participants;
drop policy if exists "participants read self" on public.participants;
drop policy if exists "owners read participants" on public.participants;
drop policy if exists "participants write own responses" on public.responses;
drop policy if exists "participants update own responses" on public.responses;
drop policy if exists "participants read own responses" on public.responses;
drop policy if exists "owners read responses" on public.responses;

-- FACILITATORS: non-anonymous authenticated users only.
create policy "facilitators create sessions"
on public.sessions for insert
to authenticated
with check (
  owner_id = auth.uid()
  and coalesce((auth.jwt()->>'is_anonymous')::boolean, false) = false
);

create policy "facilitators read own sessions"
on public.sessions for select
to authenticated
using (
  owner_id = auth.uid()
  and coalesce((auth.jwt()->>'is_anonymous')::boolean, false) = false
);

create policy "facilitators update own sessions"
on public.sessions for update
to authenticated
using (
  owner_id = auth.uid()
  and coalesce((auth.jwt()->>'is_anonymous')::boolean, false) = false
)
with check (
  owner_id = auth.uid()
  and coalesce((auth.jwt()->>'is_anonymous')::boolean, false) = false
);

-- PARTICIPANTS can discover active sessions by code. This exposes session metadata,
-- not participant names or responses.
create policy "participants find active sessions"
on public.sessions for select
to authenticated
using (status <> 'closed');

-- PARTICIPANTS: anonymous users can create/read only their own participant row.
create policy "anonymous participants create self"
on public.participants for insert
to authenticated
with check (
  user_id = auth.uid()
  and coalesce((auth.jwt()->>'is_anonymous')::boolean, false) = true
);

create policy "participants read self"
on public.participants for select
to authenticated
using (user_id = auth.uid());

-- FACILITATORS can see participants belonging to their own sessions.
create policy "facilitators read participants"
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

-- PARTICIPANT RESPONSES.
-- Round 1 is writable only while session is in round1.
-- Round 2 is writable only while session is in round2.
create policy "participants insert own responses"
on public.responses for insert
to authenticated
with check (
  exists (
    select 1
    from public.participants p
    join public.sessions s on s.id = p.session_id
    where p.id = responses.participant_id
      and p.user_id = auth.uid()
      and s.status = case when responses.round = 1 then 'round1' when responses.round = 2 then 'round2' end
  )
);

create policy "participants update own responses"
on public.responses for update
to authenticated
using (
  exists (
    select 1
    from public.participants p
    where p.id = responses.participant_id
      and p.user_id = auth.uid()
  )
)
with check (
  exists (
    select 1
    from public.participants p
    join public.sessions s on s.id = p.session_id
    where p.id = responses.participant_id
      and p.user_id = auth.uid()
      and s.status = case when responses.round = 1 then 'round1' when responses.round = 2 then 'round2' end
  )
);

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

-- FACILITATORS can read responses in their own sessions.
create policy "facilitators read responses"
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
