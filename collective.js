import { customPoemHref, customPoemId, mountPoemLibrary, removePoem, renderCustomTabs, renderPoemText, savedPoems } from './custom-poems.js?v=10';
import { bindCollectionFont } from './collection-font.js';
import { mountFeelings } from './feelings.js?v=21';
import { deleteSharedPoem, listOwnSharedPoems, poemPermissions, readSharedPoem, sharedPoemsEnabled } from './community-client.js?v=7';
import { poemTheme } from './poem-themes.js';

const collection = document.querySelector('.poem-grid');
const title = collection.querySelector('.collection-title');
const orbit = collection.querySelector('.collection-orbit');
const feelingRing = collection.querySelector('.feelings-drift');
const originalTiles = [...orbit.children];
let tiles = originalTiles;
const actions = collection.querySelector('.collection-actions');
const write = actions.querySelector('.collection-write');
const pause = collection.querySelector('.orbit-toggle');
let ownSharedPoems = [];
let orbitRefresh = 0;

function syncOrbit() {
  orbit.querySelectorAll('.square-custom').forEach(tile => tile.remove());
  for (const poem of [...savedPoems(), ...ownSharedPoems]) {
    const tile = document.createElement('a');
    const heading = document.createElement('h2');
    tile.href = customPoemHref(poem.id, poem.shared);
    tile.className = 'poem-square square-custom';
    tile.dataset.poemTheme = poemTheme(poem.theme);
    heading.textContent = poem.title;
    tile.append(heading);
    if (typeof poem.author === 'string' && poem.author.trim()) {
      const author = document.createElement('p');
      author.textContent = poem.author;
      tile.append(author);
    }
    orbit.append(tile);
    bindCollectionFont(tile, title);
  }
  layoutOrbit();
}

function syncPoemTabs(page) {
  const shared = [...ownSharedPoems];
  if (page.sharedPoem && !shared.some(poem => poem.id === page.sharedPoem.id)) shared.push(page.sharedPoem);
  renderCustomTabs(page.main.querySelector('.poem-tabs'), page.customId, shared);
}

async function refreshSharedTiles() {
  if (!sharedPoemsEnabled) return;
  const revision = ++orbitRefresh;
  try {
    const poems = await listOwnSharedPoems();
    if (revision !== orbitRefresh) return;
    ownSharedPoems = poems;
    syncOrbit();
    if (current !== home) syncPoemTabs(current);
  } catch {}
}

function layoutOrbit() {
  tiles = [...orbit.children];
  tiles.forEach((tile, index) => {
    tile.style.setProperty('--tile-angle', `${360 * index / tiles.length - 90}deg`);
  });
}

originalTiles.forEach(tile => bindCollectionFont(tile, title));
syncOrbit();
const feelings = mountFeelings(collection);

const motion = matchMedia('(prefers-reduced-motion: reduce)');

if (CSS.supports('width', 'calc(10px * cos(1deg))') && 'registerProperty' in CSS) {
  collection.classList.add('is-orbiting');
  pause.hidden = false;
  pause.addEventListener('click', () => {
    const paused = collection.toggleAttribute('data-orbit-paused');
    pause.textContent = paused ? 'Resume orbit' : 'Pause orbit';
  });

  const boostDuration = 850;
  let boostAnimations = [];
  let boostFrame = null;
  let boostStart;
  let boostAmount;

  function remainingBoost(now) {
    const elapsed = Math.max(0, now - boostStart);
    return boostAmount * Math.max(0, 1 - elapsed / boostDuration) ** 2;
  }

  function easeOrbitSpeed(now) {
    const boost = remainingBoost(now);
    for (const animation of boostAnimations) animation.updatePlaybackRate(1 + boost);
    boostFrame = boost !== 0 ? requestAnimationFrame(easeOrbitSpeed) : null;
  }

  collection.addEventListener('wheel', event => {
    if (event.ctrlKey || motion.matches) return;
    if (event.target.closest('.feelings-form')) return;
    const mode = event.deltaMode;
    const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? -event.deltaX : event.deltaY;
    if (!delta) return;

    const animation = orbit.getAnimations().find(item => item.animationName === 'collective-orbit');
    if (!animation) return;
    event.preventDefault();
    if (animation.playState !== 'running') return;
    const ringAnimation = feelingRing.getAnimations().find(item => item.animationName === 'collective-orbit');
    const animations = [animation, ringAnimation].filter(Boolean);

    const pixels = Math.abs(delta) * (mode === 1 ? 16 : mode === 2 ? collection.clientHeight : 1);
    const now = performance.now();
    const currentBoost = boostFrame !== null && animation === boostAnimations[0] ?
      remainingBoost(now) : 0;
    const direction = Math.sign(delta);
    const carry = Math.sign(currentBoost) === direction ? Math.abs(currentBoost) : 0;
    boostAnimations = animations;
    boostStart = now;
    boostAmount = direction * Math.min(9, carry + Math.max(1.8, pixels / 30));

    // Add a full turn near the start so reverse playback has room to run.
    for (const item of animations) {
      const turnDuration = item.effect.getComputedTiming().duration;
      if (direction < 0 && item.currentTime < turnDuration) item.currentTime += turnDuration;
      item.updatePlaybackRate(1 + boostAmount);
    }
    if (boostFrame === null) boostFrame = requestAnimationFrame(easeOrbitSpeed);
  }, { passive: false });
}

const homeURL = new URL(location.href);
homeURL.hash = '';
const indexURL = new URL('index.html', homeURL);
const poemLinks = [...originalTiles.filter(tile => tile.matches('a')), write];
const poemPaths = new Set(poemLinks.map(link => new URL(link.href).pathname));
poemPaths.add(new URL('compose.html', homeURL).pathname);
const home = { main: collection, title: document.title, url: homeURL };

function poemAddress(url) {
  const address = new URL(homeURL);
  if (!isHome(url)) address.hash = url.pathname.split('/').pop().replace(/\.html$/, '');
  return address;
}

function routeSlug(url) {
  return url.pathname.split('/').pop().replace(/\.html$/, '');
}

function sharedPoemId(slug) {
  return /^community-([a-f0-9-]{36})$/.exec(slug)?.[1];
}

function hashDestination(hash) {
  const slug = hash.slice(1);
  const url = new URL(`${slug}.html`, homeURL);
  return poemPaths.has(url.pathname) || customPoemId(slug) || sharedPoemId(slug) ? url : homeURL;
}
let current = home;
let navigation;

function isHome(url) {
  return url.pathname === homeURL.pathname || url.pathname === indexURL.pathname;
}

function customPage(poem, canRemove = true) {
  const main = document.createElement('main');
  main.className = 'collection-poem write-page';
  main.dataset.readingPoem = '';
  main.dataset.speechLang = 'en-US';
  main.dataset.poemTheme = poemTheme(poem.theme);
  main.innerHTML = `
    <nav class="poem-tabs" aria-label="Poems"></nav>
    <header class="poem-cover square-custom">
      <div class="poem-cover-card"><h1></h1></div>
    </header>
    <div class="poem-reading">
      <section class="poem-preview saved-poem-text" aria-label="Poem"></section>
      <div>
        <button type="button" class="poem-action" data-remove-poem>Remove poem</button>
        <span role="status" data-remove-status></span>
      </div>
    </div>`;
  const nav = main.querySelector('nav');
  const links = [['index.html', 'Collective'], ...poemLinks
    .map(link => [link.getAttribute('href'), (link.querySelector('h2') ?? link).textContent])];
  for (const [href, label] of links) {
    const link = document.createElement('a');
    link.href = href;
    link.textContent = href === 'realboy-real-girl.html' ? 'Real\u00a0Boy/\u200bReal\u00a0Girl' : label;
    if (href === 'index.html') link.setAttribute('aria-label', 'Collective home');
    nav.append(link);
  }
  main.querySelector('h1').textContent = poem.title;
  if (typeof poem.author === 'string' && poem.author.trim()) {
    const byline = document.createElement('p');
    byline.className = 'byline';
    byline.textContent = `by ${poem.author}`;
    main.querySelector('.poem-cover-card').append(byline);
  }
  renderPoemText(main.querySelector('.poem-preview'), poem.text);
  const remove = main.querySelector('[data-remove-poem]');
  remove.hidden = !canRemove;
  remove.addEventListener('click', async () => {
    if (!confirm('Remove this poem from Collective?')) return;
    remove.disabled = true;
    try {
      if (poem.shared) await deleteSharedPoem(poem.id);
      else removePoem(poem.id);
    } catch {
      main.querySelector('[data-remove-status]').textContent = 'This poem could not be removed.';
      remove.disabled = false;
      return;
    }
    syncOrbit();
    if (poem.shared) refreshSharedTiles();
    if (current.main === main) navigate(new URL('write.html', homeURL), true, true);
  });
  return main;
}

async function loadPage(url, signal) {
  if (isHome(url)) return home;
  const customId = customPoemId(routeSlug(url));
  const sharedId = sharedPoemsEnabled && sharedPoemId(routeSlug(url));
  if (customId || sharedId) {
    const poem = sharedId ? await readSharedPoem(sharedId) : savedPoems().find(poem => poem.id === customId);
    if (!poem) return home;
    const { authorId, moderator } = sharedId ? await poemPermissions().catch(() => ({})) : {};
    const canRemove = !sharedId || moderator || authorId === poem.authorId;
    const reading = await import('./reading-mode.js?v=48');
    return { main: customPage(poem, canRemove), title: `${poem.title} — Collective`, url, reading,
      customId: poem.id, sharedPoem: sharedId ? poem : undefined, visualPlan: poem.visualPlan };
  }
  if (sharedPoemId(routeSlug(url))) return home;
  const response = await fetch(url, { signal, cache: 'no-cache' });
  if (!response.ok) throw new Error('Poem could not load');
  const page = new DOMParser().parseFromString(await response.text(), 'text/html');
  const main = page.querySelector('main');
  if (!main?.querySelector('h1')) throw new Error('Poem content is missing');
  const reading = main.matches('[data-reading-poem]') ?
    await import('./reading-mode.js?v=48') : null;
  main.classList.add(...[...page.body.classList].filter(name => name !== 'home-page'));
  return { main, title: page.title, url, reading };
}

async function animatePage(page, entering, signal) {
  if (motion.matches) return;
  const items = page === home ?
    [...tiles, title, actions] : [...page.main.children].filter(item => !item.hidden).slice(0, 7);
  const animations = items.map((item, index) => {
    const tile = page === home && index < tiles.length;
    const drift = tile ? Math.cos(2 * Math.PI * index / tiles.length) * 48 : 0;
    const away = { opacity: 0, translate: `${drift}px ${entering ? 20 : -24}px` };
    const still = { opacity: 1, translate: '0px 0px' };
    return item.animate(entering ? [away, still] : [still, away], {
      duration: entering ? 380 : 230,
      delay: index * (page === home ? 16 : 30),
      easing: entering ? 'cubic-bezier(.2,.65,.3,1)' : 'ease-in',
      fill: entering ? 'backwards' : 'forwards'
    });
  });
  const cancel = () => animations.forEach(animation => animation.cancel());
  signal.addEventListener('abort', cancel, { once: true });
  await Promise.allSettled(animations.map(animation => animation.finished));
  signal.removeEventListener('abort', cancel);
  // Clear held exit styles before the reusable home element returns.
  cancel();
}

async function navigate(url, push, replace = false) {
  navigation?.abort();
  navigation = new AbortController();
  const { signal } = navigation;
  try {
    const next = await loadPage(url, signal);
    if (signal.aborted) return;
    if (next !== current) {
      await animatePage(current, false, signal);
      if (signal.aborted) return;
      current.dispose?.();
      if (current !== home) current.main.remove();
      collection.toggleAttribute('data-collection-hidden', next !== home);
      feelings.setActive(next === home);
      if (next !== home) {
        feelings.close();
        syncPoemTabs(next);
        collection.after(next.main);
      }
      current = next;
      document.title = next.title;
      const library = next.main.querySelector('[data-poem-library]');
      next.dispose = library ? mountPoemLibrary(library) : next.reading?.mountReadingMode(next.main, next.visualPlan);
      if (push) history[replace ? 'replaceState' : 'pushState'](null, '', poemAddress(next.url));
      else if (next === home && location.hash) history.replaceState(null, '', homeURL);
      window.scrollTo({ top: 0, behavior: 'instant' });
      const heading = next.main.querySelector('h1');
      heading.tabIndex = -1;
      heading.focus({ preventScroll: true });
      await animatePage(next, true, signal);
    } else if (next === home && location.hash) {
      history.replaceState(null, '', homeURL);
    }
  } catch {
    if (signal.aborted) return;
    const slug = routeSlug(url);
    const isPoemLink = customPoemId(slug) || sharedPoemId(slug);
    if (push) location.assign(isPoemLink ? homeURL : url);
    else if (isPoemLink) location.replace(homeURL);
    else location.reload();
  }
}

document.addEventListener('click', event => {
  if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey ||
      event.shiftKey || event.altKey) return;
  const link = event.target.closest('.poem-square, .poem-tabs a, .collection-write, [data-poem-library-link]');
  if (!link || link.target || link.hasAttribute('download')) return;
  const url = new URL(link.href);
  if (url.origin !== location.origin || (!isHome(url) && !poemPaths.has(url.pathname))) return;
  event.preventDefault();
  const destination = isHome(url) ? hashDestination(url.hash) : url;
  if (destination.pathname !== current.url.pathname) navigate(destination, true);
  else navigation?.abort();
});

document.addEventListener('collective:poem-saved', event => {
  event.preventDefault();
  syncOrbit();
  if (event.detail.shared) refreshSharedTiles();
  navigate(hashDestination(new URL(customPoemHref(event.detail.id, event.detail.shared), homeURL).hash), true);
});

document.addEventListener('collective:poem-removed', () => {
  syncOrbit();
  refreshSharedTiles();
});

window.addEventListener('popstate', () => navigate(hashDestination(location.hash), false));
if (location.hash) navigate(hashDestination(location.hash), false);
refreshSharedTiles();
