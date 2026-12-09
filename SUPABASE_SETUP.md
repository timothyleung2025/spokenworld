# Spoken Worlds live feelings

Supabase powers the homepage’s shared feelings and can also power a classroom poem library. By default, Your Poems uses a browser-only prototype. Poems keep their title, byline, theme, and formatting. The existing local demo runs when the public config is blank.

## Connect or update your project

1. For an existing project that already ran the community migration, run [the live feelings migration](supabase/migrations/20261209000200_live_feelings_local_poems.sql) if you have not already applied it, then run [the 20-second migration](supabase/migrations/20261209000300_twenty_second_feelings.sql) and [the required-initials migration](supabase/migrations/20261209000500_require_feeling_initials.sql) if they have not already been applied. For a new project, run [the initial migration](supabase/migrations/20261209000100_community.sql) before the later migrations.
2. Enable anonymous sign-ins in Supabase Auth. In this classroom build, leave CAPTCHA protection off and keep the Auth IP rate limit enabled.
3. Set the project URL and publishable key in [community-config.js](community-config.js). GitHub Pages serves the file directly, so no build step or environment injection is needed. The site's browser config uses only public values.
4. Deploy the updated frontend after the database migration. A frontend submission expects the database to return the new live feeling.

If this database is managed through Supabase CLI migration history, link the project and use `supabase db push --remote` instead of running the same migration through SQL Editor. [Supabase migration guide](https://supabase.com/docs/guides/deployment/database-migrations)

## Feelings and moderation

New feelings appear immediately, expire after 20 seconds, and require one to three initials. The database still enforces a five-second cooldown and a 40-per-day cap per authenticated identity. Browser roles can only supply the text and initials. Existing pending feelings stay pending so the update does not suddenly publish old submissions.

To take something out of the orbit, run the following in SQL Editor with its ID. Other browsers pick up the removal on their next refresh or fallback poll.

```sql
update public.feelings set status = 'removed' where id = '<feeling UUID>';
```

To clean up old records, run this periodically or schedule it with Supabase Cron.

```sql
delete from public.feelings
where expires_at < now() - interval '1 day'
   or (status <> 'approved' and created_at < now() - interval '7 days');
```

The project owner can access existing poem and report records in SQL Editor. The live-feelings migration disables browser access to those tables. The optional classroom migration restores public reads of published poems and authenticated creation and deletion under the policies below. Report records stay private.

## Test with two browsers

1. Open the deployed homepage in two separate browser profiles. Submit a feeling with initials in one and confirm it appears once in both without reloading, then fades and stays gone after refresh.
2. Try a second feeling within five seconds. Confirm that the rate limit applies.
3. Save a poem with a title, author, and multiple stanzas. Confirm it opens in Quiet Reading and Read Aloud in the originating browser and stays absent in the other browser.

This configuration is intended for classroom testing. Before opening submissions to the general public, restore bot protection for anonymous sign-ins and add a moderation flow suited to immediate publication. A GitHub Pages link can circulate beyond the classroom. [Supabase anonymous sign-ins](https://supabase.com/docs/guides/auth/auth-anonymous)

## Enable the classroom poem library

Keep `sharedPoems: false` in [community-config.js](community-config.js) to use the local prototype. To publish poems across browsers, first apply [the classroom poems migration](supabase/migrations/20261209000400_classroom_poems.sql) after the earlier migrations, then set `sharedPoems: true` and deploy. Test with two browser profiles before sharing with the class. Publishing makes poems available immediately. The author sees them under Your Poems, and other readers see them under Community Poems. Browser-saved drafts and prototype poems remain local and are never uploaded automatically.

To become a moderator, publish a poem from the browser you want to use. Copy the poem UUID from its URL after `#community-`. Run this in the Supabase SQL Editor, replacing the placeholder with that UUID:

```sql
insert into community_private.poem_moderators (user_id)
select author_id from public.poems where id = '<your poem UUID>'
on conflict do nothing;
```

Reopen Your Poems. Your session will now see Remove on all shared poems. Other visitors can remove only poems created by their own session. Clearing this browser’s data can lose your anonymous identity, including moderator access. If that happens, grant the role to your new identity and revoke the old one in SQL Editor.
