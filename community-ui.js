import { communityEnabled, communityPoems, deleteCommunityPoem, reportCommunityPoem } from './community-client.js?v=2';

const poemSlug = /^(community|edit-community)-([a-f0-9-]{36})$/;
export const communityRoute = slug => poemSlug.exec(slug);
export const communityHref = (id, edit = false) => `index.html#${edit ? 'edit-' : ''}community-${id}`;

function action(label, handler) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'poem-action';
  button.textContent = label;
  button.addEventListener('click', handler);
  return button;
}

export function mountCommunityLibrary(button) {
  if (!communityEnabled) return;
  button.hidden = false;
  const dialog = document.createElement('dialog');
  dialog.className = 'community-library';
  dialog.setAttribute('aria-label', 'Community poems');
  const heading = document.createElement('h2');
  heading.textContent = 'Community poems';
  const content = document.createElement('div');
  content.setAttribute('aria-live', 'polite');
  dialog.append(heading, action('Close', () => dialog.close()), content);
  document.body.append(dialog);
  function section(title, empty, poems) {
    const heading = document.createElement('h3');
    heading.textContent = title;
    content.append(heading);
    if (!poems.length) {
      const message = document.createElement('p');
      message.textContent = empty;
      content.append(message);
      return;
    }
    const list = document.createElement('ul');
    for (const poem of poems) {
      const item = document.createElement('li');
      const link = document.createElement('a');
      link.href = communityHref(poem.id);
      link.dataset.communityLink = '';
      link.textContent = poem.title;
      const status = { approved: 'Published', pending: 'Awaiting review', removed: 'Removed' }[poem.status];
      item.append(link, ` · ${poem.author} · ${status}`);
      list.append(item);
    }
    content.append(list);
  }
  dialog.addEventListener('click', event => {
    if (event.target.closest('[data-community-link]') && event.button === 0 && !event.ctrlKey &&
        !event.metaKey && !event.shiftKey && !event.altKey) dialog.close();
  });
  button.addEventListener('click', async () => {
    content.textContent = 'Loading poems…';
    dialog.showModal();
    try {
      const { own, published } = await communityPoems();
      if (!dialog.open) return;
      content.replaceChildren();
      section('Published poems', 'No community poems have been published yet.', published);
      section('Your poems', 'You have no community poems in this browser.', own);
    } catch (error) {
      content.textContent = error.message;
    }
  });
}

export function mountCommunityPoemActions(container, poem, own, onDeleted) {
  const status = document.createElement('p');
  status.setAttribute('role', 'status');
  if (own) {
    const metadata = document.createElement('p');
    metadata.textContent = {
      approved: 'Community poem · Published',
      pending: 'Community poem · Awaiting review',
      removed: 'Community poem · Removed by moderation'
    }[poem.status];
    container.append(metadata);
    if (poem.status !== 'removed') {
      const edit = document.createElement('a');
      edit.className = 'poem-action';
      edit.href = communityHref(poem.id, true);
      edit.dataset.communityLink = '';
      edit.textContent = 'Edit poem';
      container.append(edit);
    }
    container.append(action('Delete poem', async event => {
      if (!confirm('Delete this poem from Collective?')) return;
      const button = event.currentTarget;
      button.disabled = true;
      try {
        await deleteCommunityPoem(poem.id);
        onDeleted('Poem deleted.');
      } catch (error) {
        status.textContent = error.message;
        button.disabled = false;
      }
    }));
  } else {
    container.append(action('Report poem', async event => {
      const reason = prompt('Why are you reporting this poem? (Up to 240 characters)');
      if (reason === null) return;
      if (!reason.trim() || Array.from(reason.trim()).length > 240) {
        status.textContent = 'Enter a reason of up to 240 characters.';
        return;
      }
      const button = event.currentTarget;
      button.disabled = true;
      try {
        await reportCommunityPoem(poem.id, reason.trim());
        status.textContent = 'Report sent for review.';
      } catch (error) {
        status.textContent = error.message;
        button.disabled = false;
      }
    }));
  }
  container.append(status);
}
