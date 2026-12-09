begin;

-- Browser roles can still submit only text and initials. The database sets visibility.
create function community_private.publish_feeling() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.status := 'approved';
  new.expires_at := new.created_at + interval '55 seconds';
  return new;
end;
$$;
revoke all on function community_private.publish_feeling() from public, anon, authenticated;
create trigger feeling_publish before insert on public.feelings
  for each row execute function community_private.publish_feeling();

drop policy submit_pending_feelings on public.feelings;
create policy submit_live_feelings on public.feelings for insert to authenticated
  with check ((select auth.uid()) is not null and status = 'approved'
    and expires_at = created_at + interval '55 seconds');

-- Keep existing community records available to the owner in the SQL Editor.
revoke all on public.poems, public.poem_reports from public, anon, authenticated;
revoke insert (title, author_display_name, content), update (title, author_display_name, content)
  on public.poems from authenticated;
revoke insert (poem_id, reason) on public.poem_reports from authenticated;

commit;
