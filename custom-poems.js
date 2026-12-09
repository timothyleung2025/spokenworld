const storagePrefix = 'collective.custom-poem.';
const customSlug = /^custom-([a-f0-9-]{36})$/;

export function customPoemId(slug) {
  return customSlug.exec(slug)?.[1];
}

export function customPoemHref(id) {
  return `index.html#custom-${id}`;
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

export function savePoem(title, text) {
  const id = crypto.randomUUID();
  localStorage.setItem(storagePrefix + id, JSON.stringify({ title, text, createdAt: Date.now() }));
  return id;
}

export function removePoem(id) {
  localStorage.removeItem(storagePrefix + id);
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

export function renderCustomTabs(nav, currentId) {
  if (!nav) return;
  nav.querySelectorAll('[data-custom-tab]').forEach(tab => tab.remove());
  const writeTab = nav.querySelector('a[href="write.html"]');
  for (const poem of savedPoems()) {
    const tab = document.createElement('a');
    tab.href = customPoemHref(poem.id);
    tab.dataset.customTab = '';
    tab.textContent = poem.title;
    if (poem.id === currentId) tab.setAttribute('aria-current', 'page');
    if (writeTab) writeTab.before(tab);
    else nav.append(tab);
  }
}
