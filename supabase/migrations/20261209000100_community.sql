begin;

create schema if not exists community_private;
revoke all on schema community_private from public, anon, authenticated;

create table community_private.rate_limits (
  user_id uuid not null references auth.users(id) on delete cascade,
  action text not null,
  last_at timestamptz not null,
  action_day date not null,
  daily_count integer not null,
  primary key (user_id, action)
);
alter table community_private.rate_limits enable row level security;

create table public.feelings (
  id uuid primary key default gen_random_uuid(),
  text text not null check (char_length(text) between 1 and 35 and text ~ '[^[:space:]]'),
  initials text check (initials ~ '^[[:alpha:]]{1,3}$'),
  created_at timestamptz not null default now(),
  expires_at timestamptz,
  status text not null default 'pending' check (status in ('pending','approved','removed')),
  check (status <> 'approved' or expires_at is not null)
);

create table public.poems (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 48 and title ~ '[^[:space:]]'),
  author_display_name text not null check (char_length(author_display_name) between 1 and 80 and author_display_name ~ '[^[:space:]]'),
  content text not null check (char_length(content) between 1 and 12000 and content ~ '[^[:space:]]'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  published_at timestamptz,
  status text not null default 'pending' check (status in ('pending','approved','removed')),
  check (status <> 'approved' or published_at is not null)
);

create table public.poem_reports (
  poem_id uuid not null references public.poems(id) on delete cascade,
  reporter_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  reason text not null check (char_length(reason) between 1 and 240 and reason ~ '[^[:space:]]'),
  created_at timestamptz not null default now(),
  primary key (poem_id, reporter_id)
);

create index feelings_active on public.feelings (expires_at desc) where status = 'approved';
create index poems_public on public.poems (published_at desc) where status = 'approved';
create index poems_author on public.poems (author_id, updated_at desc);
create index reports_reporter on public.poem_reports (reporter_id);
alter table public.feelings enable row level security;
alter table public.poems enable row level security;
alter table public.poem_reports enable row level security;

revoke all on public.feelings, public.poems, public.poem_reports from public, anon, authenticated;
grant select on public.feelings, public.poems to anon, authenticated;
grant insert (text, initials) on public.feelings to authenticated;
grant insert (title, author_display_name, content), update (title, author_display_name, content) on public.poems to authenticated;
grant delete on public.poems to authenticated;
grant insert (poem_id, reason) on public.poem_reports to authenticated;

create policy read_approved_feelings on public.feelings for select to anon, authenticated
  using (status = 'approved' and expires_at > now());
create policy submit_pending_feelings on public.feelings for insert to authenticated
  with check ((select auth.uid()) is not null and status = 'pending' and expires_at is null);
create policy read_published_poems on public.poems for select to anon, authenticated
  using (status = 'approved' and published_at <= now());
create policy read_own_poems on public.poems for select to authenticated
  using (author_id = (select auth.uid()));
create policy submit_own_poems on public.poems for insert to authenticated
  with check (author_id = (select auth.uid()) and status = 'pending' and published_at is null);
create policy edit_own_poems on public.poems for update to authenticated
  using (author_id = (select auth.uid()) and status <> 'removed')
  with check (author_id = (select auth.uid()) and status = 'pending' and published_at is null);
create policy delete_own_poems on public.poems for delete to authenticated
  using (author_id = (select auth.uid()));
create policy report_published_poems on public.poem_reports for insert to authenticated
  with check (reporter_id = (select auth.uid()) and exists (
    select 1 from public.poems p where p.id = poem_id and p.status = 'approved'
      and p.published_at <= now() and p.author_id <> (select auth.uid())
  ));

-- The primary key serializes concurrent requests for each identity and action.
create function community_private.consume_limit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  action_name text := TG_TABLE_NAME;
  cooldown interval := case TG_TABLE_NAME
    when 'feelings' then interval '5 seconds'
    when 'poems' then interval '20 seconds'
    else interval '30 seconds'
  end;
  daily_limit integer := case TG_TABLE_NAME when 'feelings' then 40 else 12 end;
  sent_at timestamptz := clock_timestamp();
  utc_day date := (sent_at at time zone 'UTC')::date;
begin
  if actor is null then
    if current_setting('role', true) in ('anon','authenticated') then
      raise exception 'Sign in to contribute.' using errcode = '42501';
    end if;
    return new;
  end if;
  insert into community_private.rate_limits as limits (user_id, action, last_at, action_day, daily_count)
    values (actor, action_name, sent_at, utc_day, 1)
  on conflict (user_id, action) do update set
    last_at = excluded.last_at,
    action_day = excluded.action_day,
    daily_count = case when limits.action_day = excluded.action_day then limits.daily_count + 1 else 1 end
    where limits.last_at <= excluded.last_at - cooldown
      and (limits.action_day <> excluded.action_day or limits.daily_count < daily_limit);
  if not found then
    raise exception 'Please wait a moment before trying again.' using errcode = 'PT429';
  end if;
  return new;
end;
$$;

create function community_private.poem_revision() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := clock_timestamp();
  if current_user = 'authenticated' then
    new.status := 'pending';
    new.published_at := null;
  elsif new.status = 'approved' and old.status <> 'approved' then
    new.published_at := clock_timestamp();
  elsif new.status <> 'approved' then
    new.published_at := null;
  end if;
  return new;
end;
$$;

create function community_private.feeling_expiry() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.status = 'approved' then
    if old.status <> 'approved' then
      new.expires_at := clock_timestamp() + interval '55 seconds';
    end if;
  else
    new.expires_at := null;
  end if;
  return new;
end;
$$;

revoke all on all functions in schema community_private from public, anon, authenticated;
create trigger feeling_rate before insert on public.feelings
  for each row execute function community_private.consume_limit();
create trigger feeling_approval before update on public.feelings
  for each row execute function community_private.feeling_expiry();
create trigger poem_rate before insert or update on public.poems
  for each row execute function community_private.consume_limit();
create trigger poem_revision before update on public.poems
  for each row execute function community_private.poem_revision();
create trigger report_rate before insert on public.poem_reports
  for each row execute function community_private.consume_limit();

create function public.recent_feelings() returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object('now', now(), 'rows', coalesce(jsonb_agg(
    jsonb_build_object('id', id, 'text', text, 'initials', initials, 'expires_at', expires_at)
  ), '[]'::jsonb))
  from (select id, text, initials, expires_at from public.feelings
    where status = 'approved' and expires_at > now() order by expires_at desc limit 9) active;
$$;
revoke all on function public.recent_feelings() from public;
grant execute on function public.recent_feelings() to anon, authenticated;

alter publication supabase_realtime add table public.feelings;
commit;
