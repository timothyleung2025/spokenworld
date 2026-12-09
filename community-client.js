import { communityConfig } from './community-config.js?v=4';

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
    throw new Error('The community service could not complete that request. Try again.');
  }
  return data;
}

export async function submitCommunityFeeling(text, initials) {
  const api = await signedInClient();
  unwrap(await api.from('feelings').insert({ text, initials: initials || null }).select('id').single());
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

export const sharedPoemsEnabled = communityEnabled && communityConfig.sharedPoems === true;
const poemFields = 'id,author_id,title,author_display_name,theme';
const decodePoem = row => ({
  id: row.id, authorId: row.author_id, title: row.title, author: row.author_display_name,
  theme: row.theme, text: row.content, shared: true
});

export async function poemPermissions() {
  const authorId = await viewerId();
  const api = await client();
  return { authorId, moderator: Boolean(authorId && unwrap(await api.rpc('can_moderate_poems'))) };
}

function publishedPoems(api) {
  return api.from('poems').select(poemFields).eq('status', 'approved')
    .order('published_at', { ascending: false }).order('id');
}

export async function listOwnSharedPoems() {
  const authorId = sharedPoemsEnabled && await viewerId();
  return authorId ? ownPoems(await client(), authorId) : [];
}

async function ownPoems(api, authorId) {
  const poems = [];
  const pageSize = 100;
  for (let offset = 0; ; offset += pageSize) {
    const page = unwrap(await publishedPoems(api).eq('author_id', authorId).range(offset, offset + pageSize - 1));
    poems.push(...page.map(decodePoem));
    if (page.length < pageSize) return poems;
  }
}

export async function listSharedPoems(authorId) {
  const api = await client();
  const others = publishedPoems(api).limit(100);
  if (!authorId) return unwrap(await others).map(decodePoem);
  const [publicRows, own] = await Promise.all([
    others.neq('author_id', authorId),
    ownPoems(api, authorId)
  ]);
  return [...own, ...unwrap(publicRows).map(decodePoem)];
}

export async function readSharedPoem(id) {
  const api = await client();
  const row = unwrap(await api.from('poems').select(`${poemFields},content`).eq('id', id)
    .eq('status', 'approved').maybeSingle());
  return row ? decodePoem(row) : null;
}

export async function publishSharedPoem(title, text, author, theme) {
  const api = await signedInClient();
  const row = unwrap(await api.from('poems').insert({ title, content: text, author_display_name: author, theme })
    .select('id').single());
  return row.id;
}

export async function deleteSharedPoem(id) {
  const api = await client();
  const row = unwrap(await api.from('poems').delete().eq('id', id).select('id').maybeSingle());
  if (!row) throw new Error('This poem could not be removed.');
}
