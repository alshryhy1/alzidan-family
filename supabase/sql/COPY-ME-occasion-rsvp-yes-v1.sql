-- Open this file, Select All, paste in Supabase SQL Editor
-- COPY-ME: Preset id: maint.occasion_rsvp_yes_v1
-- Names of people who said حاضر on gatherings — Pulse / Home digest.
-- Names only, no phones. Fail-open on the app if this function is missing.

create or replace function public.occasion_rsvp_yes_v1(p_occasion_ids bigint[])
returns table (
  occasion_id bigint,
  sender_name text
)
language sql
stable
security definer
set search_path = public
as $$
  select
    i.occasion_id,
    coalesce(
      nullif(split_part(btrim(coalesce(i.sender_name, '')), ' ', 1), ''),
      'فرد من العائلة'
    ) as sender_name
  from public.occasion_interactions i
  join public.family_events e on e.id = i.occasion_id
  where p_occasion_ids is not null
    and cardinality(p_occasion_ids) > 0
    and i.occasion_id = any (p_occasion_ids)
    and i.interaction_type_key = 'inv_yes'
    and coalesce(e.manual_hidden, false) is not true
    and lower(nullif(btrim(coalesce(e.type, '')), '')) in (
      'feast', 'gathering', 'family_meetup', 'dinner', 'lunch', 'general',
      'wedding', 'contract', 'graduation', 'promotion', 'retirement', 'aqiqa',
      'finjal_asr', 'finjal_isha', 'finjal_hawlna', 'hayya_allah',
      'وليمة', 'اجتماع عائلي', 'اجتماع', 'لقاء عائلي',
      'دعوة عشاء', 'دعوة غداء', 'دعوة عائلية', 'دعوة',
      'حفل زواج', 'عقد قران', 'حفل تخرج', 'حفل ترقية', 'حفل تقاعد', 'عقيقة',
      'فنجال بعد صلاة العصر', 'فنجال العصر',
      'فنجال بعد صلاة العشاء', 'فنجال العشاء',
      'فنجال والم اللي حولنا', 'فنجال والم الي حولنا',
      'مناسبة عامة'
    )
  order by i.created_at asc nulls last, i.id asc;
$$;

revoke all on function public.occasion_rsvp_yes_v1(bigint[]) from public;
grant execute on function public.occasion_rsvp_yes_v1(bigint[]) to anon, authenticated, service_role;

comment on function public.occasion_rsvp_yes_v1(bigint[]) is
  'Public first-name list of inv_yes on gatherings. No phones.';

notify pgrst, 'reload schema';
