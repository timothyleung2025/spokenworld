begin;

alter table public.poems add column theme text not null default 'clay'
  check (theme in ('clay', 'lilac', 'honey', 'moss', 'midnight'));

create table community_private.poem_moderators (
  user_id uuid primary key references auth.users(id) on delete cascade
);
alter table community_private.poem_moderators enable row level security;

create function public.can_moderate_poems() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from community_private.poem_moderators where user_id = (select auth.uid())
  );
$$;
revoke all on function public.can_moderate_poems() from public, anon, authenticated;
grant execute on function public.can_moderate_poems() to authenticated;

create function community_private.publish_classroom_poem() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.status := 'approved';
  new.published_at := now();
  return new;
end;
$$;
revoke all on function community_private.publish_classroom_poem() from public, anon, authenticated;
create trigger classroom_poem_publish before insert on public.poems
  for each row execute function community_private.publish_classroom_poem();

alter policy submit_own_poems on public.poems
  with check (author_id = (select auth.uid()) and status = 'approved' and published_at = now());
create policy moderator_read_poems on public.poems for select to authenticated
  using ((select public.can_moderate_poems()));
alter policy delete_own_poems on public.poems
  using (author_id = (select auth.uid()) or (select public.can_moderate_poems()));

grant select on public.poems to anon, authenticated;
grant insert (title, author_display_name, content, theme) on public.poems to authenticated;
grant delete on public.poems to authenticated;

commit;
