import { communityConfig } from './community-config.js?v=2';

const { url, publishableKey } = communityConfig;
export const communityEnabled = Boolean(url && publishableKey.startsWith('sb_publishable_'));
let clientPromise;
let signInPromise;
let nextChannel = 0;

function client() {
  if (!communityEnabled) throw new Error('Community publishing is not configured.');
  clientPromise ??= import('https://esm.sh/@supabase/supabase-js@2?target=es2022')
    .then(({ createClient }) => createClient(url, publishableKey))
    .catch(error => {
      clientPromise = undefined;
      throw error;
    });
  return clientPromise;
}

export async function viewerId() {
  const api = await client();
  const { data } = await api.auth.getSession();
  return data.session?.user.id;
}

async function signedInClient() {
  const api = await client();
  if (await viewerId()) return api;
  signInPromise ??= (async () => {
    const { error } = await api.auth.signInAnonymously();
    if (error) throw new Error('Could not start your anonymous session. Try again.');
  })().finally(() => { signInPromise = undefined; });
  await signInPromise;
  return api;
}

function unwrap({ data, error }) {
  if (error) {
    if (error.code === 'PT429') throw new Error(error.message);
    if (error.code === '23505') throw new Error('You already reported this poem.');
    throw new Error('The community service could not complete that request. Try again.');
  }
  return data;
}

export async function submitCommunityFeeling(text, initials) {
  const api = await signedInClient();
  unwrap(await api.from('feelings').insert({ text, initials: initials || null }));
}

export function watchCommunityFeelings(onSnapshot, onError) {
  let stopped = false;
  let channel;
  let api;
  let loading = false;
  let queued = false;
  async function refresh() {
    if (stopped || document.hidden) return;
    if (loading) {
      queued = true;
      return;
    }
    loading = true;
    try {
      api ??= await client();
      if (stopped) return;
      if (!channel) {
        channel = api.channel(`spoken-worlds-feelings-${nextChannel++}`)
          .on('postgres_changes', { event: '*', schema: 'public', table: 'feelings' }, refresh)
          .subscribe(status => { if (status === 'SUBSCRIBED') refresh(); });
      }
      const snapshot = unwrap(await api.rpc('recent_feelings'));
      if (!stopped) onSnapshot(snapshot);
    } catch {
      if (!stopped) onError();
    } finally {
      loading = false;
      if (queued && !stopped) {
        queued = false;
        refresh();
      }
    }
  }
  const poll = setInterval(refresh, 8000);
  window.addEventListener('online', refresh);
  document.addEventListener('visibilitychange', refresh);
  refresh();
  return () => {
    stopped = true;
    clearInterval(poll);
    window.removeEventListener('online', refresh);
    document.removeEventListener('visibilitychange', refresh);
    if (channel) api.removeChannel(channel);
  };
}

const poemFields = 'id,author_id,title,author_display_name,content,status,updated_at';
const toPoem = row => ({
  id: row.id, authorId: row.author_id, title: row.title, author: row.author_display_name,
  text: row.content, status: row.status, revision: row.updated_at, community: true
});

export async function communityPoems() {
  const api = await client();
  const id = await viewerId();
  const fields = 'id,author_id,title,author_display_name,status,updated_at';
  const [published, own] = await Promise.all([
    api.from('poems').select(fields).eq('status', 'approved').order('published_at', { ascending: false }).limit(24),
    id ? api.from('poems').select(fields).eq('author_id', id).order('updated_at', { ascending: false }).limit(24) : { data: [] }
  ]);
  return { published: unwrap(published).map(toPoem), own: unwrap(own).map(toPoem) };
}

export async function communityPoem(id) {
  const api = await client();
  const row = unwrap(await api.from('poems').select(poemFields).eq('id', id).maybeSingle());
  return row ? toPoem(row) : null;
}

export async function saveCommunityPoem(title, text, author, draft) {
  const api = await signedInClient();
  const values = { title, content: text, author_display_name: author };
  const request = draft
    ? api.from('poems').update(values).eq('id', draft.id).eq('updated_at', draft.revision)
    : api.from('poems').insert(values);
  const row = unwrap(await request.select('id').maybeSingle());
  if (!row) throw new Error('This poem changed since you opened it. Reopen it before editing.');
  return row.id;
}

export async function deleteCommunityPoem(id) {
  const api = await signedInClient();
  const row = unwrap(await api.from('poems').delete().eq('id', id).select('id').maybeSingle());
  if (!row) throw new Error('This poem is no longer available to delete.');
}

export async function reportCommunityPoem(poemId, reason) {
  const api = await signedInClient();
  unwrap(await api.from('poem_reports').insert({ poem_id: poemId, reason }));
}
