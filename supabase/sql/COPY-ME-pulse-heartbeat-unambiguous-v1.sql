-- Open this file, Select All, paste in Supabase SQL Editor
-- COPY-ME: Preset id: maint.pulse_heartbeat_unambiguous_v1
-- One heartbeat RPC. Drop uuid + text overloads that make PostgREST return PGRST203.
-- p_phone is accepted so old callers still match; it is never stored.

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

  if to_regclass('public.pulse_presence') is null then
    return jsonb_build_object('ok', true, 'online', 0);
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

notify pgrst, 'reload schema';

select
  to_regprocedure('public.pulse_heartbeat_v1(text, text)') is not null as has_heartbeat,
  to_regprocedure('public.pulse_heartbeat_v1(uuid)') is null as uuid_overload_gone;
