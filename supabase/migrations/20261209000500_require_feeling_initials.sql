begin;

-- Existing feelings stay readable. New visitor submissions require initials.
alter policy submit_live_feelings on public.feelings
  with check ((select auth.uid()) is not null and status = 'approved'
    and expires_at = created_at + interval '20 seconds' and initials is not null);

commit;
