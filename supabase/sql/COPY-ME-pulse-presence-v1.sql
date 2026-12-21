-- Pulse presence: anonymous foreground sessions for «متواجد الآن».
-- Open this file, Select All, paste in Supabase SQL Editor.
-- No name, no phone, no GPS. Count only. Safe to re-run.
-- One heartbeat signature only — uuid + text overloads make PostgREST return PGRST203.

create table if not exists public.pulse_presence (
  session_id uuid primary key,
  last_seen timestamptz not null default now()
);

comment on table public.pulse_presence is
  'Anonymous in-app presence for Pulse. session_id is a device-local random uuid; never bind to phone.';

create index if not exists pulse_presence_last_seen_idx
  on public.pulse_presence (last_seen desc);

alter table public.pulse_presence enable row level security;

revoke all on table public.pulse_presence from public, anon, authenticated;

drop function if exists public.pulse_heartbeat_v1(uuid);
drop function if exists public.pulse_heartbeat_v1(text);
drop function if exists public.pulse_heartbeat_v1(text, text);

create or replace function public.pulse_heartbeat_v1(
  p_session_id text,
  p_phone text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_sid uuid;
  v_online int := 0;
begin
  begin
    v_sid := nullif(btrim(coalesce(p_session_id, '')), '')::uuid;
  exception when invalid_text_representation then
    return jsonb_build_object('ok', false, 'online', 0);
  end;

  if v_sid is null then
    return jsonb_build_object('ok', false, 'online', 0);
  end if;

  insert into public.pulse_presence (session_id, last_seen)
  values (v_sid, now())
  on conflict (session_id) do update
    set last_seen = now();

  delete from public.pulse_presence
  where last_seen < now() - interval '15 minutes';

  select count(*)::int into v_online
  from public.pulse_presence
  where last_seen > now() - interval '3 minutes';

  return jsonb_build_object('ok', true, 'online', coalesce(v_online, 0));
end;
$fn$;

comment on function public.pulse_heartbeat_v1(text, text) is
  'Anonymous Pulse heartbeat. session_id only; p_phone is ignored and never stored.';

revoke all on function public.pulse_heartbeat_v1(text, text) from public;
grant execute on function public.pulse_heartbeat_v1(text, text) to anon, authenticated;

-- Read-only count for the home-screen widget. Does not insert a session.
create or replace function public.pulse_online_count_v1()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_online int := 0;
begin
  if to_regclass('public.pulse_presence') is null then
    return jsonb_build_object('ok', true, 'online', 0);
  end if;
  select count(*)::int into v_online
  from public.pulse_presence
  where last_seen > now() - interval '3 minutes';
  return jsonb_build_object('ok', true, 'online', coalesce(v_online, 0));
end;
$$;

revoke all on function public.pulse_online_count_v1() from public;
grant execute on function public.pulse_online_count_v1() to anon, authenticated;

notify pgrst, 'reload schema';

select
  to_regprocedure('public.pulse_heartbeat_v1(text, text)') is not null as has_heartbeat,
  to_regprocedure('public.pulse_heartbeat_v1(uuid)') is null as uuid_overload_gone;
