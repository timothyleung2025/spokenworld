# Spoken Worlds community setup

Spoken Worlds is a static HTML site with browser-native ES modules. Community features use one Supabase project. The blank configuration uses the existing local demo with starter feelings, clickable photo phrases, and poems saved in the browser. No local contribution is uploaded automatically.

## Connect your project

1. Create a Supabase project for Spoken Worlds. Run [the community migration](supabase/migrations/20261209000100_community.sql) once in its SQL Editor. The migration creates the tables, security policies, rate limits, and Realtime publication entry. If you use the CLI, apply it through the migration history instead of the SQL Editor.
2. In Supabase Auth settings, enable **anonymous sign-ins** and leave **CAPTCHA protection** off during classroom testing. If you previously enabled CAPTCHA in this project, turn it off for the test. Keep the IP-based Auth rate limit for anonymous sign-ins enabled.
3. Fill in [community-config.js](community-config.js) with the project `url` and `publishableKey`. [.env.example](.env.example) lists the equivalent names. GitHub Pages serves the JS config directly, so it needs no build step and does not read `.env`. Keep secret keys and the database password out of the frontend.
4. Serve the repository with `python3 -m http.server 8000` for a local preview, or deploy the updated files to your Pages branch. Run the two-browser test below. If you already applied the migration, leave it in place.

For the Supabase CLI workflow, initialize the CLI metadata with `supabase init` if needed. From the project root, run:

```sh
supabase login
supabase link --project-ref YOUR_PROJECT_REF
supabase db push --remote
```

Dashboard and CLI references are available in [Supabase anonymous sign-ins](https://supabase.com/docs/guides/auth/auth-anonymous), [CAPTCHA setup](https://supabase.com/docs/guides/auth/auth-captcha), [API keys](https://supabase.com/docs/guides/getting-started/migrating-to-new-api-keys), and [database migrations](https://supabase.com/docs/guides/deployment/database-migrations).

## Moderation

The SQL Editor is the moderation interface. New feelings and poems, including poem edits, begin pending. Authors can see their own pending poems in **Community poems → Your poems**. Browser sessions retain ownership. Clearing site data can permanently lose access to an anonymous identity.

Review queues in the SQL Editor:

```sql
select id, text, initials, created_at
from public.feelings where status = 'pending' order by created_at;

select id, title, author_display_name, content, updated_at
from public.poems where status = 'pending' order by updated_at;

select r.poem_id, p.title, r.reason, r.created_at
from public.poem_reports r join public.poems p on p.id = r.poem_id
order by r.created_at desc;
```

Review the text and bylines before approval. Replace the placeholders below with the exact reviewed UUIDs. For a poem, also paste its reviewed `updated_at`. That condition keeps a concurrent edit from being approved sight unseen.

```sql
update public.feelings set status = 'approved'
where id = '<reviewed feeling UUID>' and status = 'pending';

update public.poems set status = 'approved'
where id = '<reviewed poem UUID>' and status = 'pending'
  and updated_at = '<reviewed updated_at>';

update public.poems set status = 'removed' where id = '<poem UUID>';
update public.feelings set status = 'removed' where id = '<feeling UUID>';
```

A feeling starts its 55-second lifespan at approval. Homepage clients refetch on Realtime events and reconnect, and poll every eight seconds as a fallback. The database snapshot includes server time so a client can compute the remaining lifetime. The animation uses that remaining time even if a visitor opens the page mid-lifespan.

Run cleanup periodically in SQL Editor or schedule the statement through Supabase Cron. This example keeps pending feelings available for review for seven days. Retain anonymous users with owned poems because deleting those identities cascades to their poems.

```sql
delete from public.feelings
where expires_at < now() - interval '1 day'
   or (status <> 'approved' and created_at < now() - interval '7 days');
```

## Data and access

| Table | Access and relationships |
| --- | --- |
| `feelings` | Public reads require approval and unexpired database time. Signed-in visitors can submit text and optional initials. Database-generated metadata and approval are reserved for moderation. |
| `poems` | `author_id` defaults to the Supabase Auth user ID. Readers can see only approved, published poems, plus their own poems in any status. RLS guards editing and deletion. Column grants limit edits to title, byline, and content. Edits reset publication and require review again. |
| `poem_reports` | References the poem and reporter. A signed-in visitor can report someone else’s published poem once. Reports are visible only to privileged database users. |
| `community_private.rate_limits` | Private and keyed by Auth identity and feature. Database triggers apply cooldowns of 5 seconds per feeling, 20 seconds per poem submission or edit, and 30 seconds per report. UTC daily limits are 40 feelings, 12 poem submissions or edits, and 12 reports per identity. |

Poem content is stored as text and rendered as text nodes. Existing indentation, stanza breaks, and line breaks feed the same Quiet Reading and Read Aloud systems as browser-saved poems. Public poems expose a pseudonymous author ID for ownership controls. Authors can use a pen name. The library shows the latest 24 published poems and the latest 24 poems owned by the current browser’s identity, with direct links for individual poems.

## Two-browser acceptance test

Use two browser profiles with independent storage, **A** and **B**, and keep both on the same configured test site.

1. **Feelings.** In A, submit a feeling with initials. The site starts an anonymous session on the first submission. Confirm it says the feeling was sent for review and is absent in B. Approve it in SQL Editor. Verify it appears in both profiles without a reload and appears once after refreshing B. Keep B open until the word fades, then refresh again to confirm it stays gone. Try an invalid or rapid second submission. Navigate to a built-in poem and back to check the homepage reconnects.
2. **Poems.** In A, submit a poem with multiple stanzas and indented lines. Open the pending poem via **Your poems** and copy the link. Verify B cannot read that link before approval. Approve it and reopen the library in B. Check Quiet Reading formatting and try Read Aloud with a microphone.
3. **Ownership and moderation.** In B, confirm the published poem offers Report and submit a test report. Verify it appears in SQL Editor. In A, edit the poem. B should lose access until the edit is reapproved. After reapproval, delete it from A and reopen the library in B. The poem should be absent, and its direct link should show it is unavailable.
4. **Existing experience.** Open a built-in poem on desktop and mobile. Check the nav, Quiet Reading, microphone status, waveform, visual effects, and return to Collective. On the homepage, check photo-triggered feelings and the orbit controls.

Run automated JavaScript tests with `node --test tests/*.test.mjs`. This static repo has no build command.

## Before opening submissions to the public

Restore bot protection for anonymous sign-ins. For Turnstile, add the widget to the client, pass its token to `signInAnonymously`, and enable CAPTCHA enforcement in Supabase Auth. Test the full flow before turning on public submissions. Keep the database policies, moderation queue, and rate limits in place. The classroom build has per-identity submission limits and an Auth IP limit, so someone who obtains many anonymous identities could still flood the pending queue. A GitHub Pages link can be shared beyond the class.
