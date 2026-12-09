import { deleteSharedPoem, listOwnSharedPoems, listSharedPoems, poemPermissions, sharedPoemsEnabled } from './community-client.js?v=6';
import { poemTheme } from './poem-themes.js';


const storagePrefix = 'collective.custom-poem.';
const customSlug = /^custom-([a-f0-9-]{36})$/;

export function customPoemId(slug) {
  return customSlug.exec(slug)?.[1];
}

export function customPoemHref(id, shared = false) {
  return `index.html#${shared ? 'community' : 'custom'}-${id}`;
}

export function savedPoems() {
  try {
    return Object.keys(localStorage)
      .filter(key => key.startsWith(storagePrefix))
      .flatMap(key => {
        try {
          const poem = JSON.parse(localStorage.getItem(key));
          const id = key.slice(storagePrefix.length);
          return customPoemId(`custom-${id}`) && typeof poem?.title === 'string' &&
            typeof poem.text === 'string' ? [{ ...poem, id }] : [];
        } catch {
          return [];
        }
      })
      .sort((a, b) => a.createdAt - b.createdAt);
  } catch {
    return [];
  }
}

export function savePoem(title, text, author, theme = 'clay') {
  const id = crypto.randomUUID();
  localStorage.setItem(storagePrefix + id, JSON.stringify({ title, text, author, theme: poemTheme(theme), createdAt: Date.now() }));
  return id;
}

export function removePoem(id) {
  localStorage.removeItem(storagePrefix + id);
}

export function mountPoemLibrary(library) {
  const events = new AbortController();
  const options = { signal: events.signal };
  const yourPoems = library.querySelector('[data-your-poems]');
  const communityPoems = library.querySelector('[data-demo-poems]');
  const status = library.querySelector('[data-library-status]');
  let shared = [];
  let permissions = {};

  function renderList(container, poems, emptyMessage) {
    if (!poems.length) {
      container.replaceChildren();
      if (!emptyMessage) return;
      const message = document.createElement('p');
      message.textContent = emptyMessage;
      container.append(message);
      return;
    }
    const list = document.createElement('ul');
    for (const poem of poems) {
      const item = document.createElement('li');
      const link = document.createElement('a');
      link.href = customPoemHref(poem.id, poem.shared);
      link.className = 'poem-library-tile';
      link.dataset.poemTheme = poemTheme(poem.theme);
      link.dataset.poemLibraryLink = '';
      link.textContent = poem.title;
      link.title = poem.author ? `${poem.title} · ${poem.author}` : poem.title;
      item.append(link);
      if (!poem.shared || permissions.moderator || poem.authorId === permissions.authorId) {
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.dataset.removeLocalPoem = poem.id;
        remove.toggleAttribute('data-shared-poem', Boolean(poem.shared));
        remove.textContent = 'Remove';
        remove.setAttribute('aria-label', `Remove ${poem.title}`);
        item.append(remove);
      }
      list.append(item);
    }
    container.replaceChildren(list);
  }

  function render() {
    const poems = savedPoems().reverse();
    renderList(yourPoems, [...poems, ...shared.filter(poem => poem.authorId === permissions.authorId)]);
    renderList(communityPoems, shared.filter(poem => poem.authorId !== permissions.authorId), 'No poems have been added yet.');
  }

  async function loadShared() {
    status.textContent = 'Loading community poems…';
    try {
      permissions = await poemPermissions();
      shared = await listSharedPoems(permissions.authorId);
      if (events.signal.aborted) return;
      render();
      status.textContent = '';
    } catch {
      status.textContent = 'Community poems could not load.';
    }
  }

  library.addEventListener('click', async event => {
    const button = event.target.closest('[data-remove-local-poem]');
    if (!button || button.disabled || !confirm('Remove this poem?')) return;
    button.disabled = true;
    try {
      const id = button.dataset.removeLocalPoem;
      if (button.hasAttribute('data-shared-poem')) {
        await deleteSharedPoem(id);
        shared = shared.filter(poem => poem.id !== id);
      } else {
        removePoem(id);
      }
      render();
      renderCustomTabs(library.closest('main').querySelector('.poem-tabs'), undefined,
        shared.filter(poem => poem.authorId === permissions.authorId));
      library.dispatchEvent(new CustomEvent('collective:poem-removed', { bubbles: true }));
      status.textContent = 'Poem removed.';
    } catch {
      status.textContent = 'This poem could not be removed.';
      button.disabled = false;
    }
  }, options);
  window.addEventListener('storage', event => {
    if (event.key === null || event.key.startsWith(storagePrefix)) render();
  }, options);
  render();
  if (sharedPoemsEnabled) {
    loadShared();
  }
  return () => events.abort();
}

export function renderPoemText(container, text) {
  const stanzas = text.split(/\n(?:[ \t]*\n)+/).filter(stanza => stanza.trim());
  const paragraphs = stanzas.map(stanza => {
    const paragraph = document.createElement('p');
    for (const [index, text] of stanza.split('\n').entries()) {
      if (index) paragraph.append(document.createElement('br'));
      const line = document.createElement('span');
      if (text.trim()) line.dataset.readingLine = '';
      line.textContent = text;
      paragraph.append(line);
    }
    return paragraph;
  });
  container.replaceChildren(...paragraphs);
  container.hidden = !paragraphs.length;
  return paragraphs.length > 0;
}

export function renderCustomTabs(nav, currentId, shared = []) {
  if (!nav) return;
  nav.querySelectorAll('[data-custom-tab]').forEach(tab => tab.remove());
  const writeTab = nav.querySelector('a[href="write.html"]');
  for (const poem of [...savedPoems(), ...shared]) {
    const tab = document.createElement('a');
    const label = document.createElement('span');
    tab.href = customPoemHref(poem.id, poem.shared);
    tab.dataset.customTab = '';
    tab.dataset.poemTheme = poemTheme(poem.theme);
    tab.title = poem.title;
    const extraCharacters = Math.max(0, Array.from(poem.title).length - 16);
    tab.style.setProperty('--nav-label-reduction', `${extraCharacters * 0.005}rem`);
    label.textContent = poem.title;
    tab.append(label);
    if (poem.id === currentId) tab.setAttribute('aria-current', 'page');
    if (writeTab) writeTab.before(tab);
    else nav.append(tab);
  }
}

export function mountCustomTabs(nav) {
  renderCustomTabs(nav);
  if (sharedPoemsEnabled) {
    listOwnSharedPoems().then(poems => {
      if (nav?.isConnected) renderCustomTabs(nav, undefined, poems);
    }).catch(() => {});
  }
}
