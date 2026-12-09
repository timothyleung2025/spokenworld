import { createFeelingStore, feelingLifetime, feelingLimit } from './feelings-store.js?v=3';
import { communityEnabled, submitCommunityFeeling, watchCommunityFeelings } from './community-client.js?v=7';

const starters = [
  'hopeful', 'restless', 'soft', 'curious', 'tender', 'a little lost', 'quietly glad', 'homesick',
  'unhurried', 'wide awake', 'wistful', 'lighthearted', 'uncertain', 'at ease', 'full of wonder', 'in between'
];
const starterCount = 7;
const sharedFeelingLifetime = 20000;
const angles = [220, 272, 323, 15, 66, 117, 169, 246, 298, 349, 41, 92, 143, 195, 0, 181];
const arrivalColors = ['#a33e66', '#4854ae', '#6442ae', '#167761', '#9a5228', '#8e456f'];

export function mountFeelings(collection) {
  const toggle = collection.querySelector('[aria-controls="feelings-form"]');
  const form = collection.querySelector('.feelings-form');
  const input = form.querySelector('#feeling-text');
  const initialsInput = form.querySelector('#feeling-initials');
  const error = form.querySelector('.feelings-error');
  const announcement = collection.querySelector('.feelings-announcement');
  const drift = collection.querySelector('.feelings-drift');
  const orbit = collection.querySelector('.collection-orbit');
  const store = createFeelingStore();
  const words = new Map();
  const samples = [];
  const photoFeelings = [];
  const communityStatus = collection.querySelector('[data-feelings-community-status]');
  let liveFeelings = [];
  let stopWatching;
  let nextPhotoId = 0;
  let nextSample = 0;
  let activeHome = true;
  let timer;
  const sizes = new ResizeObserver(entries => {
    for (const { target, contentRect } of entries) {
      target.parentElement?.style.setProperty('--feeling-half-width', `${contentRect.width / 2}px`);
    }
  });

  function removeWord(tile) {
    sizes.unobserve(tile.firstElementChild);
    tile.remove();
  }

  function aimThroughGap(tile, orbitAngle) {
    const obstacles = Array.from(orbit.children, square => square.getBoundingClientRect());
    const halfWidth = tile.firstElementChild.offsetWidth / 2;
    tile.style.setProperty('--feeling-half-width', `${halfWidth}px`);
    tile.style.animation = 'none';
    tile.style.setProperty('--feeling-entry', '0');
    const spawn = tile.getBoundingClientRect();
    const startX = (spawn.left + spawn.right) / 2;
    const startY = (spawn.top + spawn.bottom) / 2;
    tile.style.setProperty('--feeling-entry', '1');
    let bestAngle = 270 - orbitAngle;
    let bestScore = Infinity;
    for (const offset of [0, -12, 12, -24, 24, -36, 36, -48, 48, -60, 60]) {
      const angle = 270 + offset - orbitAngle;
      tile.style.setProperty('--feeling-angle', `${angle}deg`);
      const end = tile.getBoundingClientRect();
      const endX = (end.left + end.right) / 2;
      const endY = (end.top + end.bottom) / 2;
      let score = Math.abs(offset);
      for (let step = 0; step <= 12; step++) {
        const x = startX + (endX - startX) * step / 12;
        const y = startY + (endY - startY) * step / 12;
        if (obstacles.some(rect => x + halfWidth + 24 > rect.left &&
          x - halfWidth - 24 < rect.right && y + 22 > rect.top && y - 22 < rect.bottom)) {
          score += 100;
        }
      }
      if (score < bestScore) {
        bestAngle = angle;
        bestScore = score;
      }
      if (score === Math.abs(offset)) break;
    }
    tile.style.setProperty('--feeling-angle', `${bestAngle}deg`);
    tile.style.removeProperty('--feeling-entry');
    tile.style.removeProperty('animation');
  }

  function addWord(text, slot, createdAt, lifetime, entryId, initials) {
    const tile = document.createElement('div');
    tile.className = 'orbit-feeling';
    const age = Date.now() - createdAt;
    tile.style.setProperty('--float-x', `${10 + slot % 4 * 2}px`);
    tile.style.setProperty('--float-y', slot % 2 ? '11px' : '-13px');
    tile.style.setProperty('--float-period', `${9 + slot % 5 * 2}s`);
    tile.style.setProperty('--float-phase', `-${slot * 3 + 2}s`);
    const word = document.createElement('span');
    word.textContent = text;
    if (initials) {
      const signature = document.createElement('small');
      signature.className = 'feeling-signature';
      signature.textContent = ` ${initials}`;
      word.append(signature);
    }
    word.toggleAttribute('data-long-feeling', text.length > 20);
    if (entryId !== undefined) {
      tile.dataset.contributed = '';
      // The random submission ID keeps its color consistent across tabs and reloads.
      const colorIndex = Array.from(entryId).reduce((sum, character) => sum + character.charCodeAt(0), 0);
      word.style.setProperty('--feeling-arrival-color', arrivalColors[colorIndex % arrivalColors.length]);
    }
    tile.style.setProperty('--feeling-angle', `${angles[slot]}deg`);
    tile.style.setProperty('--feeling-age', `-${age}ms`);
    tile.style.setProperty('--feeling-life', `${lifetime}ms`);
    tile.append(word);
    drift.append(tile);
    if (entryId !== undefined && age < 2900 && getComputedStyle(tile).position === 'absolute') {
      const orbitAngle = parseFloat(getComputedStyle(drift).getPropertyValue('--orbit-angle')) || 0;
      aimThroughGap(tile, orbitAngle);
    }
    sizes.observe(word);
    return tile;
  }

  function close(restoreFocus = false) {
    if (form.hidden) return;
    form.hidden = true;
    toggle.setAttribute('aria-expanded', 'false');
    if (restoreFocus) toggle.focus();
  }

  function refresh() {
    clearTimeout(timer);
    if (!activeHome || document.hidden) return;
    const now = Date.now();
    for (let slot = 0; slot < starterCount; slot++) {
      const sample = samples[slot];
      if (sample?.expiresAt > now) continue;
      if (sample) removeWord(sample.tile);
      let text;
      do {
        text = starters[nextSample++ % starters.length];
      } while (samples.some(item => item?.tile.textContent === text));
      const lifetime = sample ? 5000 + Math.round(Math.random() * 10000) : 6000 + slot * 1400;
      samples[slot] = { tile: addWord(text, slot, now, lifetime), expiresAt: now + lifetime };
    }
    while (photoFeelings.length && now - photoFeelings[0].createdAt >= feelingLifetime) {
      photoFeelings.shift();
    }
    liveFeelings = liveFeelings.filter(entry => entry.expiresAt > now);
    const localEntries = [...store.read(now), ...photoFeelings].map(entry => ({
      ...entry, expiresAt: entry.createdAt + feelingLifetime
    }));
    const entries = [...localEntries, ...liveFeelings]
      .sort((a, b) => a.createdAt - b.createdAt).slice(-feelingLimit);
    const active = new Set(entries.map(entry => entry.id));
    for (const [id, { tile }] of words) {
      if (active.has(id)) continue;
      removeWord(tile);
      words.delete(id);
    }
    const occupied = new Set([...words.values()].map(word => word.slot));
    for (const entry of entries) {
      if (words.has(entry.id)) continue;
      const slot = angles.findIndex((_, index) => index >= starterCount &&
        index < starterCount + feelingLimit && !occupied.has(index));
      if (slot < 0) break;
      occupied.add(slot);
      words.set(entry.id, {
        tile: addWord(entry.text, slot, entry.createdAt, entry.expiresAt - entry.createdAt, entry.id, entry.initials),
        slot
      });
    }
    const nextSampleExpiry = Math.min(...samples.map(sample => sample.expiresAt));
    const nextEntryExpiry = Math.min(...entries.map(entry => entry.expiresAt));
    timer = setTimeout(refresh, Math.max(30, Math.min(nextSampleExpiry, nextEntryExpiry) - now));
  }

  toggle.addEventListener('click', () => {
    if (!form.hidden) {
      close(true);
      return;
    }
    form.hidden = false;
    toggle.setAttribute('aria-expanded', 'true');
    error.textContent = '';
    input.focus();
  });
  orbit.addEventListener('click', event => {
    const photo = event.target.closest('[data-photo-feeling]');
    if (!photo) return;
    const text = photo.dataset.photoFeeling;
    photoFeelings.push({ id: `photo-${nextPhotoId++}`, text, createdAt: Date.now() });
    if (photoFeelings.length > feelingLimit) photoFeelings.shift();
    refresh();
    announcement.textContent = `${text} is now floating around Collective.`;
  });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const initials = initialsInput.value.trim().normalize('NFC');
    if (!/^\p{L}{1,3}$/u.test(initials)) {
      error.textContent = 'Enter one to three letters for your initials.';
      initialsInput.focus();
      return;
    }
    if (communityEnabled) {
      const text = input.value.trim().replace(/\s+/gu, ' ');
      if (!text || Array.from(text).length > 35) {
        error.textContent = 'Enter a word or short phrase of up to 35 characters.';
        input.focus();
        return;
      }
      const submit = form.querySelector('[type="submit"]');
      if (submit.disabled) return;
      submit.disabled = true;
      try {
        await submitCommunityFeeling(text, initials);
        form.reset();
        close(true);
        communityStatus.textContent = 'Feeling sent.';
      } catch (failure) {
        error.textContent = failure.message;
      } finally {
        submit.disabled = false;
      }
      return;
    }
    const result = store.submit(input.value, Date.now(), initials);
    if (result.error) {
      error.textContent = result.error;
      (result.field === 'initials' ? initialsInput : input).focus();
      return;
    }
    form.reset();
    refresh();
    close(true);
    announcement.textContent = `${result.entry.text} is now floating around Collective.`;
  });
  form.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      event.preventDefault();
      close(true);
    }
  });
  document.addEventListener('pointerdown', event => {
    if (!form.hidden && !form.contains(event.target) && !toggle.contains(event.target)) close();
  });
  window.addEventListener('storage', event => {
    if (event.key === store.key || event.key === null) refresh();
  });
  document.addEventListener('visibilitychange', refresh);
  function syncHome() {
    refresh();
    if (!communityEnabled || !activeHome || stopWatching) return;
    stopWatching = watchCommunityFeelings(snapshot => {
      const receivedAt = Date.now();
      const clockOffset = receivedAt - Date.parse(snapshot.now);
      liveFeelings = snapshot.rows.map(row => {
        const expiresAt = Date.parse(row.expires_at) + clockOffset;
        return { id: row.id, text: row.text, initials: row.initials, expiresAt, createdAt: expiresAt - sharedFeelingLifetime };
      });
      if (communityStatus.textContent === 'Live feelings are reconnecting.') communityStatus.textContent = '';
      refresh();
    }, () => { communityStatus.textContent = 'Live feelings are reconnecting.'; });
  }
  function pauseHome() {
    clearTimeout(timer);
    stopWatching?.();
    stopWatching = undefined;
  }
  window.addEventListener('pagehide', pauseHome);
  window.addEventListener('pageshow', syncHome);
  syncHome();
  return {
    close,
    setActive(value) {
      activeHome = value;
      if (value) syncHome();
      else pauseHome();
    }
  };
}
