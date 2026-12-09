export const feelingLifetime = 12000;
export const feelingLimit = 9;
export const maxFeelingLength = 35;
const cooldown = 3000;
const key = 'spoken-worlds.feelings.v1';
const initialsPattern = /^\p{L}{1,3}$/u;

function normalize(text) {
  return String(text ?? '').replace(/\s+/gu, ' ').trim();
}

function validEntry(entry, now) {
  return typeof entry?.id === 'string' && typeof entry.text === 'string' &&
    entry.text.length > 0 && entry.text.length <= maxFeelingLength &&
    Number.isFinite(entry.createdAt) && entry.createdAt <= now && now - entry.createdAt < feelingLifetime;
}

export function createFeelingStore(getStorage = () => localStorage) {
  let memory = [];
  let storageAvailable = true;

  function persist() {
    if (!storageAvailable) return;
    try {
      getStorage().setItem(key, JSON.stringify(memory));
    } catch {
      storageAvailable = false;
    }
  }

  function read(now = Date.now()) {
    if (storageAvailable) {
      try {
        const parsed = JSON.parse(getStorage().getItem(key) || '[]');
        memory = Array.isArray(parsed) ? parsed : [];
      } catch {
        storageAvailable = false;
      }
    }
    const count = memory.length;
    memory = memory.filter(entry => validEntry(entry, now))
      .sort((a, b) => a.createdAt - b.createdAt).slice(-feelingLimit);
    if (count !== memory.length) persist();
    return memory.map(({ initials, ...entry }) => typeof initials === 'string' && initialsPattern.test(initials)
      ? { ...entry, initials } : entry);
  }

  function submit(raw, now = Date.now(), rawInitials = '') {
    const text = normalize(raw);
    if (!text) return { error: 'Enter a word or short phrase.' };
    if (text.length > maxFeelingLength) return { error: 'Keep your feeling to 35 characters or fewer.' };
    const initials = rawInitials.trim().normalize('NFC');
    if (initials && !initialsPattern.test(initials)) {
      return { error: 'Use up to three letters for your initials.', field: 'initials' };
    }
    const latest = read(now).at(-1);
    if (latest && now - latest.createdAt < cooldown) return { error: 'Give it a moment before adding another feeling.' };
    const entry = { id: globalThis.crypto?.randomUUID?.() ?? String(now), text, createdAt: now };
    if (initials) entry.initials = initials;
    memory = [...memory, entry].slice(-feelingLimit);
    persist();
    return { entry };
  }

  return { read, submit, key };
}
