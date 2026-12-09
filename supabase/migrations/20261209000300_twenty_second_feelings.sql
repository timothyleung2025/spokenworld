begin;

create or replace function community_private.publish_feeling() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.status := 'approved';
  new.expires_at := new.created_at + interval '20 seconds';
  return new;
end;
$$;

create or replace function community_private.feeling_expiry() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.status = 'approved' then
    if old.status <> 'approved' then
      new.expires_at := clock_timestamp() + interval '20 seconds';
    end if;
  else
    new.expires_at := null;
  end if;
  return new;
end;
$$;

alter policy submit_live_feelings on public.feelings
  with check ((select auth.uid()) is not null and status = 'approved'
    and expires_at = created_at + interval '20 seconds');

commit;
