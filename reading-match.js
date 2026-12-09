const filler = new Set(('a an and as at be but by for from i in is it me my of on or so that the their them then there they this to uh um was we were with you your').split(' '));
const commonSingle = new Set(('about after again before being could every first going never other should something still think three through today under until where which while would').split(' '));

export function readingWords(text) {
  return text.toLowerCase().normalize('NFD').replace(/\p{M}|['’]/gu, '')
    .match(/[\p{L}\p{N}]+/gu) || [];
}

export function indexReadingLines(lines) {
  const frequency = new Map();
  for (const line of lines) {
    for (const word of new Set(line)) frequency.set(word, (frequency.get(word) ?? 0) + 1);
  }
  return lines.map(line => line.map(word => ({
    word,
    frequency: frequency.get(word),
    weight: filler.has(word) ? 0.22 : 1 + 0.65 / Math.sqrt(frequency.get(word))
  })));
}

function similarity(a, b) {
  if (a === b) return 1;
  if (Math.min(a.length, b.length) < 4 || Math.abs(a.length - b.length) > 1) return 0;
  let i = 0;
  let j = 0;
  let edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i++;
      j++;
      continue;
    }
    if (++edits > 1) return 0;
    if (a.length >= b.length) i++;
    if (b.length >= a.length) j++;
  }
  return edits + a.length - i + b.length - j <= 1 ? 0.73 : 0;
}

const empty = {
  score: 0, meaningful: 0, exact: 0, rare: 0, first: -1, word: -1,
  lastContent: -1, heardAt: -1, chain: 0, phrase: 0, exactWords: 0
};

function align(heard, expected, start, exactBits, limit = 40) {
  // Local, ordered alignment gives more credit to distinctive matches than to filler.
  // Missing poem words and extra transcript words carry small costs.
  let row = Array(heard.length + 1).fill(empty);
  let best = empty;
  const end = Math.min(expected.length, start + limit);
  for (let index = start; index < end; index++) {
    const token = expected[index];
    const next = [empty];
    for (let i = 1; i <= heard.length; i++) {
      const above = row[i];
      const left = next[i - 1];
      const diagonal = row[i - 1];
      const match = similarity(token.word, heard[i - 1]);
      let cell = empty;
      if (above.score > token.weight * 0.13) cell = { ...above, score: above.score - token.weight * 0.13 };
      if (left.score - 0.16 > cell.score) cell = { ...left, score: left.score - 0.16 };
      if (match && diagonal.score + token.weight * match >= cell.score) {
        const meaningful = token.weight >= 1;
        const exact = meaningful && match === 1;
        const close = diagonal.lastContent >= 0 && index - diagonal.lastContent <= 3 &&
          i - 1 - diagonal.heardAt <= 3;
        const chain = meaningful ? 1 + (close ? diagonal.chain : 0) : diagonal.chain;
        cell = {
          score: diagonal.score + token.weight * match,
          meaningful: diagonal.meaningful + Number(meaningful),
          exact: diagonal.exact + Number(exact),
          rare: diagonal.rare + Number(exact && token.frequency === 1),
          first: diagonal.first < 0 ? index : diagonal.first,
          word: index,
          lastContent: meaningful ? index : diagonal.lastContent,
          heardAt: meaningful ? i - 1 : diagonal.heardAt,
          chain,
          phrase: Math.max(chain, diagonal.phrase),
          exactWords: diagonal.exactWords | (exact ? exactBits[i - 1] : 0)
        };
        if (cell.score > best.score) best = cell;
      }
      next.push(cell);
    }
    row = next;
  }
  return best;
}

function exactWordBits(heard) {
  return heard.map(word => 1 << heard.indexOf(word));
}

function measure(match, expected) {
  const weight = expected.slice(match.first, match.word + 1).reduce((sum, token) => sum + token.weight, 0);
  return match.score / Math.max(1, weight);
}

function localMatch(heard, lines, index, wordIndex, anchorWord) {
  const bits = exactWordBits(heard);
  const candidates = [];
  let current;
  for (let line = index; line < Math.min(index + 5, lines.length); line++) {
    const expected = lines[line];
    const distance = line - index;
    const starts = distance === 0 ? new Set([0, Math.max(0, anchorWord - 3), Math.max(0, wordIndex - 4)]) : [0];
    let match = empty;
    for (const start of starts) {
      const candidate = align(heard, expected, start, bits);
      if (candidate.score > match.score && candidate.word >= (distance === 0 ? wordIndex : 0)) match = candidate;
    }
    if (!match.score) continue;
    const coverage = measure(match, expected);
    const rank = match.score + coverage * 0.55 - distance * 0.48 - match.first * 0.07;
    const ends = match.word === expected.length - 1 &&
      (match.meaningful >= 2 && coverage >= 0.6 || expected.length <= 3 && match.first === 0 && coverage >= 0.95);
    const result = { ...match, line, rank, ends, coverage };
    if (distance === 0) {
      if (match.meaningful || coverage >= 0.95) current = result;
      continue;
    }
    const enough = distance === 1 ? 2 : distance === 2 ? 3 : 4;
    if (match.meaningful >= enough && match.exact >= (distance > 1 ? 2 : 1) &&
        match.score >= enough * 0.95 && coverage >= 0.55) candidates.push(result);
    else if (distance === 1 && wordIndex >= lines[index].length - 1 && match.rare === 1 &&
        expected.filter(token => token.weight >= 1).length === 1 && ends && coverage >= 0.95) {
      candidates.push(result);
    }
  }
  candidates.sort((a, b) => b.rank - a.rank);
  const [candidate, runnerUp] = candidates;
  const margin = candidate ? candidate.rank - Math.max(current?.rank ?? 0, runnerUp?.rank ?? 0) : 0;
  return { current, local: candidate && { ...candidate, margin }, forward: margin >= 0.55 ? candidate : undefined, margin };
}

function recoveryMatch(heard, latestCount, lines, index) {
  if (heard.length < 3) return;
  const heardWords = new Set(heard.filter(word => !filler.has(word)));
  const windows = [];
  // Cheap exact-word shortlist first. Run the fuzzier alignment on only the best windows.
  for (let start = index; start < lines.length; start++) {
    const first = lines[start];
    const second = lines[start + 1] ?? [];
    const weights = new Map();
    for (const token of [...first, ...second]) {
      if (heardWords.has(token.word)) weights.set(token.word, token.weight);
    }
    if (weights.size < 3) continue;
    windows.push({ start, hint: [...weights.values()].reduce((sum, weight) => sum + weight, 0) });
  }
  windows.sort((a, b) => b.hint - a.hint || a.start - b.start);
  // A widely repeated phrase must stay on hold even when the shortlist is full.
  if (windows.length > 14 && windows[13].hint >= windows[0].hint - 0.4) return;
  const bits = exactWordBits(heard);
  const positions = new Map();
  for (const { start } of windows.slice(0, 14)) {
    const first = lines[start];
    const second = lines[start + 1] ?? [];
    const expected = [...first, ...second];
    const shared = expected.flatMap((token, i) => heardWords.has(token.word) ? [Math.max(0, i - 12)] : []);
    const starts = expected.length > 64 ? new Set([0, ...shared.slice(-5)]) : [0];
    let match = empty;
    for (const offset of starts) {
      const candidate = align(heard, expected, offset, bits, 64);
      if (candidate.score > match.score) match = candidate;
    }
    if (match.exact < 3 || match.phrase < 2 || match.heardAt < heard.length - latestCount) continue;
    let distinct = 0;
    for (let bits = match.exactWords; bits; bits &= bits - 1) distinct++;
    if (distinct < 3) continue;
    const coverage = measure(match, expected);
    if (coverage < 0.57) continue;
    const line = start + Number(match.lastContent >= first.length);
    const word = match.lastContent - (line > start ? first.length : 0);
    const rank = match.score + match.phrase * 0.19 + match.rare * 0.2 + coverage * 0.4;
    const candidate = { ...match, line, word, distinct, coverage, rank };
    if (rank > (positions.get(line)?.rank ?? 0)) positions.set(line, candidate);
  }
  const [best, runnerUp] = [...positions.values()].sort((a, b) => b.rank - a.rank);
  if (!best || best.line <= index) return;
  return { ...best, margin: best.rank - (runnerUp?.rank ?? 0) };
}

function shortMatch(heard, lines, index) {
  const positions = new Map();
  const start = Math.max(0, heard.length - 10);
  for (let i = start; i < heard.length; i++) {
    if (!filler.has(heard[i])) positions.set(heard[i], i);
  }
  const pairs = [];
  let single;
  for (let line = Math.max(0, index - 2); line < lines.length; line++) {
    const hits = [];
    let pair;
    for (const [word, token] of lines[line].entries()) {
      const heardAt = positions.get(token.word);
      if (heardAt === undefined) continue;
      const first = hits.findLast(hit => hit.heardAt < heardAt && heardAt - hit.heardAt <= 4 &&
        word - hit.word <= 7);
      if (first && (!pair || heardAt > pair.heardAt)) {
        pair = { line, word, heardAt, exact: 2, rank: 2 };
      }
      hits.push({ word, heardAt });
      if (line > index && line <= index + 16 && token.frequency === 1 && token.word.length >= 5 &&
          !commonSingle.has(token.word) && (!single || heardAt > single.heardAt)) {
        single = { line, word, heardAt, exact: 1, rank: 1 };
      }
    }
    if (pair) pairs.push(pair);
  }
  if (pairs.length) {
    const latest = Math.max(...pairs.map(pair => pair.heardAt));
    if (single?.heardAt > latest && single.heardAt >= heard.length - 2) return single;
    const candidates = pairs.filter(pair => pair.heardAt === latest);
    if (candidates.length === 1 && candidates[0].line > index) return candidates[0];
    return;
  }
  if (single?.heardAt >= heard.length - 3) return single;
}

export function matchReadingWindow(transcript, lines, index, wordIndex = -1, anchorWord = -1, history = []) {
  const heard = readingWords(transcript).slice(-30);
  if (!heard.length) return {};
  const local = localMatch(heard, lines, index, wordIndex, anchorWord);
  // Do not search far ahead when nearby evidence is clear.
  const clearLocal = local.forward && (local.forward.line === index + 1 || local.margin >= 1.35);
  if (clearLocal && local.forward.heardAt >= heard.length - 2) return local;
  const precise = shortMatch(heard, lines, index);
  if (clearLocal && (!precise || precise.line <= local.forward.line ||
      precise.heardAt < local.forward.heardAt + 2)) return local;
  const currentIsClear = local.current?.meaningful >= 3 && local.current.coverage >= 0.66;
  if (currentIsClear && (!precise || precise.heardAt < local.current.heardAt + 2)) return local;
  const combined = [...history, ...heard].slice(-30);
  const recovery = recoveryMatch(combined, heard.length, lines, index);
  return { ...local, recovery, precise };
}
