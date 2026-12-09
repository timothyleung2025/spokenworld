import { customPoemHref, renderCustomTabs, renderPoemText, savePoem } from './custom-poems.js';

import { mountVisualWorld } from './visual-worlds.js';
import { visualPlans } from './visual-scenes.js';

const AudioEngine = window.AudioContext || window.webkitAudioContext;
const SpeechEngine = window.SpeechRecognition || window.webkitSpeechRecognition;

function words(text) {
  return text.toLowerCase().normalize('NFD').replace(/\p{M}|['’]/gu, '')
    .match(/[\p{L}\p{N}]+/gu) || [];
}

function wordCost(a, b) {
  if (a === b) return 0;
  if (a.length < 4 || b.length < 4 || Math.abs(a.length - b.length) > 1) return 1;
  let left = 0;
  let right = 0;
  let edits = 0;
  while (left < a.length && right < b.length) {
    if (a[left] === b[right]) {
      left++;
      right++;
      continue;
    }
    if (++edits > 1) return 1;
    if (a.length >= b.length) left++;
    if (b.length >= a.length) right++;
  }
  return edits + a.length - left + b.length - right <= 1 ? 0.4 : 1;
}

function wordSpans(line) {
  const walker = document.createTreeWalker(line, NodeFilter.SHOW_TEXT);
  const textNodes = [];
  while (walker.nextNode()) textNodes.push(walker.currentNode);

  for (const node of textNodes) {
    const fragment = document.createDocumentFragment();
    let end = 0;
    for (const token of node.data.matchAll(/[\p{L}\p{N}][\p{L}\p{N}\p{M}'’]*/gu)) {
      fragment.append(node.data.slice(end, token.index));
      const span = document.createElement('span');
      span.dataset.readingWord = '';
      span.textContent = token[0];
      fragment.append(span);
      end = token.index + token[0].length;
    }
    if (!end) continue;
    fragment.append(node.data.slice(end));
    node.replaceWith(fragment);
  }
}

function alignedPrefixes(heard, expected, start) {
  // Align every prefix against the latest recognized words, ignoring earlier speech.
  let row = Array(heard.length + 1).fill(0);
  const matches = [];
  for (let index = start; index < expected.length; index++) {
    const word = expected[index];
    const next = [row[0] + 1];
    for (const [i, token] of heard.entries()) {
      next.push(Math.min(next[i] + 1, row[i + 1] + 1, row[i] + wordCost(token, word)));
    }
    const length = index - start + 1;
    if (wordCost(heard.at(-1), word) < 1) {
      matches.push({ index, length, score: 1 - next.at(-1) / length });
    }
    row = next;
  }
  return matches;
}

class ReadingMode {
  constructor(poem, visualPlan) {
    this.poem = poem;
    this.stage = document.createElement('section');
    this.stage.className = 'reading-stage';
    this.stage.setAttribute('aria-label', 'Poem follow-along');
    this.stage.hidden = true;
    this.controls = document.createElement('div');
    this.controls.className = 'reading-controls';
    this.controls.innerHTML = `
      <div class="reading-actions">
        <button type="button" data-reading-toggle>
          <span class="reading-mic" aria-hidden="true"></span>
          <span data-reading-label>Read Aloud</span>
        </button>
        <button type="button" data-reading-next hidden>Next line</button>
        <button type="button" data-reading-language hidden>Enable word tracking</button>
        <span class="reading-status"><span role="status"></span><span data-reading-voice aria-hidden="true"></span></span>
      </div>`;
    poem.querySelector('.poem-reading').prepend(this.controls, this.stage);
    this.toggle = this.controls.querySelector('[data-reading-toggle]');
    this.label = this.controls.querySelector('[data-reading-label]');
    this.next = this.controls.querySelector('[data-reading-next]');
    this.language = this.controls.querySelector('[data-reading-language]');
    this.status = this.controls.querySelector('[role="status"]');
    this.voice = this.controls.querySelector('[data-reading-voice]');
    this.motion = matchMedia('(prefers-reduced-motion: reduce)');
    this.events = new AbortController();
    const options = { signal: this.events.signal };
    this.toggle.addEventListener('click', () => this.session ? this.stop() : this.start(), options);
    this.next.addEventListener('click', () => this.selectLine(this.index + 1, true), options);
    this.language.addEventListener('click', () => this.installSpeech(this.session), options);
    window.addEventListener('pagehide', () => this.stop(), options);
    this.visualWorld = mountVisualWorld(poem, this.controls.querySelector('.reading-actions'),
      visualPlan, options.signal);
    this.draft = poem.querySelector('[data-poem-draft]');
    if (this.draft) this.mountDraft(options);
  }

  mountDraft(options) {
    const form = this.draft.form;
    const title = form.querySelector('[data-poem-title]');
    const submit = form.querySelector('[type="submit"]');
    const status = form.querySelector('[data-poem-save-status]');
    const preview = this.poem.querySelector('[data-poem-preview]');
    const draftKey = 'collective-poem-draft';
    const titleKey = 'collective-poem-title';
    try {
      this.draft.value = sessionStorage.getItem(draftKey) || '';
      title.value = sessionStorage.getItem(titleKey) || '';
    } catch {}

    const updatePreview = () => {
      const hasPoem = renderPoemText(preview, this.draft.value);
      this.toggle.disabled = !hasPoem;
      submit.disabled = !hasPoem;
    };
    updatePreview();
    form.addEventListener('input', event => {
      if (event.target === this.draft) updatePreview();
      status.textContent = '';
      try {
        sessionStorage.setItem(draftKey, this.draft.value);
        sessionStorage.setItem(titleKey, title.value);
      } catch {}
    }, options);

    form.addEventListener('submit', event => {
      event.preventDefault();
      const text = this.draft.value;
      if (!text.trim()) return;
      let id;
      try {
        id = savePoem(title.value.trim() || text.trim().split('\n')[0].slice(0, 48).trim(), text);
      } catch {
        status.textContent = 'This browser could not save the poem. Your draft is still here.';
        return;
      }
      form.reset();
      updatePreview();
      try {
        sessionStorage.removeItem(draftKey);
        sessionStorage.removeItem(titleKey);
      } catch {}
      const saved = new CustomEvent('collective:poem-saved', { detail: { id }, bubbles: true, cancelable: true });
      if (form.dispatchEvent(saved)) location.assign(customPoemHref(id));
    }, options);
  }

  async start() {
    this.lines = [...this.poem.querySelectorAll('[data-reading-line]')];
    if (!this.lines.length) return;
    this.visualWorld?.setLines(this.lines);
    this.lineText = this.lines.map(line => line.textContent.trim());
    this.lineWords = this.lineText.map(words);
    const session = { level: 0, speaking: false };
    this.session = session;
    this.label.textContent = 'Cancel';
    this.status.textContent = 'Waiting for microphone permission…';

    if (!navigator.mediaDevices?.getUserMedia || !AudioEngine) {
      this.activate('Microphone input is unavailable here. Use Next line to follow along.');
      return;
    }

    try {
      // Resume from the button gesture for browsers with audio autoplay restrictions.
      session.context = new AudioEngine();
      const resumed = session.context.resume();
      await Promise.all([resumed, navigator.mediaDevices.getUserMedia({ audio: true }).then(stream => {
        if (this.session === session && !session.audioFailed) session.stream = stream;
        else stream.getTracks().forEach(track => track.stop());
      })]);
      if (this.session !== session) return;

      const source = session.context.createMediaStreamSource(session.stream);
      session.analyser = session.context.createAnalyser();
      session.analyser.fftSize = 1024;
      session.samples = new Float32Array(session.analyser.fftSize);
      source.connect(session.analyser);
      session.source = source;
      for (const track of session.stream.getAudioTracks()) {
        track.onended = () => {
          this.releaseAudio(session);
          this.releaseSpeech(session);
          this.clearWord();
          this.status.textContent = 'Microphone disconnected. Use Next line to follow along.';
        };
      }
      this.activate('Mic on');
      this.voice.textContent = ' · Waiting for voice';
      this.prepareSpeech(session);
      session.frame = requestAnimationFrame(time => this.updateAudio(session, time));
    } catch (error) {
      if (this.session !== session) return;
      this.releaseAudio(session);
      const reason = error.name === 'NotAllowedError' ? 'Microphone access was denied.' :
        'The microphone could not start.';
      this.activate(reason + ' Use Next line to follow along.');
    }
  }

  activate(message) {
    this.poem.dataset.readingPhase = 'active';
    this.label.textContent = 'Stop reading';
    this.status.textContent = message;
    this.next.hidden = false;
    this.stage.hidden = false;
    this.selectLine(0, true);
  }

  selectLine(index, reveal = false) {
    if (index < 0 || index >= this.lines.length) return;
    this.clearWord();
    this.lines[this.index]?.removeAttribute('aria-current');
    this.index = index;
    this.visualWorld?.setLine(index);
    const line = this.lines[index];
    line.setAttribute('aria-current', 'true');
    this.poem.dataset.activeCue = line.closest('[data-reading-cue]')?.dataset.readingCue || '';
    this.next.setAttribute('aria-disabled', String(index === this.lines.length - 1));
    this.renderStage();
    if (reveal) {
      const bounds = this.stage.getBoundingClientRect();
      if (bounds.top < this.controls.getBoundingClientRect().bottom || bounds.top > innerHeight * 0.65) {
        this.stage.scrollIntoView({ block: 'start', behavior: this.motion.matches ? 'instant' : 'smooth' });
      }
    }
  }

  renderStage() {
    const previous = new Map([...this.stage.children].map(line => [
      Number(line.dataset.stageLine), { line, top: line.getBoundingClientRect().top }
    ]));
    const visible = this.lineText.slice(this.index, this.index + 4).map((text, offset) => {
      const index = this.index + offset;
      const line = previous.get(index)?.line || document.createElement('p');
      if (!line.hasAttribute('data-stage-line')) {
        line.dataset.stageLine = index;
        line.textContent = text;
        wordSpans(line);
      }
      if (offset === 0) line.setAttribute('aria-current', 'true');
      else line.removeAttribute('aria-current');
      return line;
    });
    this.stage.replaceChildren(...visible);
    this.stageWords = [...visible[0].querySelectorAll('[data-reading-word]')];
    if (this.motion.matches) return;
    for (const line of visible) {
      const old = previous.get(Number(line.dataset.stageLine));
      line.getAnimations().forEach(animation => animation.cancel());
      const offset = old ? old.top - line.getBoundingClientRect().top : 18;
      line.animate([
        { translate: `0 ${offset}px`, opacity: old ? 0.8 : 0 },
        { translate: 'none', opacity: 1 }
      ], { duration: 320, easing: 'cubic-bezier(.2,.7,.3,1)' });
    }
  }

  updateAudio(session, time) {
    if (this.session !== session || session.audioFailed) return;
    const elapsed = Math.min(100, time - (session.lastFrame ?? time - 16));
    session.lastFrame = time;
    session.analyser.getFloatTimeDomainData(session.samples);
    let power = 0;
    for (const sample of session.samples) power += sample * sample;
    const rms = Math.sqrt(power / session.samples.length);

    // Hysteresis and a short hold keep natural gaps between syllables from flashing.
    if (rms > (session.speaking ? 0.009 : 0.016)) session.lastVoice = time;
    const speaking = time - (session.lastVoice ?? -Infinity) < 280;
    if (speaking !== session.speaking) {
      session.speaking = speaking;
      this.voice.textContent = speaking ? ' · Voice detected' : ' · Waiting for voice';
    }
    const target = speaking ? Math.min(1, Math.max(0, (rms - 0.009) * 8)) : 0;
    const response = target > session.level ? 90 : 420;
    session.level += (target - session.level) * (1 - Math.exp(-elapsed / response));
    this.visualWorld?.setVoice(session.level);
    this.poem.style.setProperty('--reading-level', this.motion.matches ? '0' : session.level.toFixed(3));
    session.frame = requestAnimationFrame(nextTime => this.updateAudio(session, nextTime));
  }

  clearWord() {
    clearTimeout(this.advanceTimer);
    this.stageWords?.[this.wordIndex]?.removeAttribute('data-current-word');
    this.wordIndex = -1;
  }

  follow(transcript, anchor) {
    const heard = words(transcript).slice(-24);
    if (!heard.length) return;
    let best;
    for (let line = this.index; line < Math.min(anchor.line + 4, this.lines.length); line++) {
      const expected = this.lineWords[line];
      const distance = line - anchor.line;
      const starts = line === anchor.line && anchor.word >= 0 ? [0, anchor.word + 1] : [0];
      for (const start of starts) {
        for (const match of alignedPrefixes(heard, expected, start)) {
          if (line === this.index && match.index < this.wordIndex) continue;
          if (line > this.index && distance === 1 && match.length < 2 &&
              (this.index !== anchor.line || this.wordIndex < this.lineWords[anchor.line].length - 1)) continue;
          if (distance > 1 && (match.length < 5 || match.length !== expected.length)) continue;
          const threshold = match.length <= 2 || distance > 1 ? 0.99 : 0.72;
          if (match.score < threshold) continue;
          const rank = match.score + Math.min(match.length, 8) * 0.07 - Math.max(0, distance) * 0.12;
          if (!best || rank > best.rank) best = { line, word: match.index, rank };
        }
      }
    }
    if (!best) return false;
    if (best.line === this.index && best.word === this.wordIndex) return true;
    if (best.line !== this.index) this.selectLine(best.line);
    this.clearWord();
    this.wordIndex = best.word;
    this.stageWords[best.word]?.setAttribute('data-current-word', '');
    if (best.line + 1 < this.lines.length && best.word === this.lineWords[best.line].length - 1) {
      this.advanceTimer = setTimeout(() => this.selectLine(best.line + 1), 600);
    }
    return true;
  }

  async prepareSpeech(session) {
    const lang = this.poem.dataset.speechLang || document.documentElement.lang || 'en';
    session.speechOptions = { langs: [lang], processLocally: true };
    let availability;
    try {
      if (SpeechEngine?.available && 'processLocally' in SpeechEngine.prototype) {
        availability = await SpeechEngine.available(session.speechOptions);
      }
    } catch {}
    if (this.session !== session || session.audioFailed) return;
    if (availability === 'available') {
      this.startSpeech(session);
    } else if (availability === 'downloadable' && SpeechEngine.install) {
      this.language.hidden = false;
      this.status.textContent = 'Mic on · Download the language pack to follow words on this device, or use Next line.';
    } else {
      this.status.textContent = 'Mic on · On-device word tracking is unavailable. Use Next line.';
    }
  }

  async installSpeech(session) {
    if (!session || session.audioFailed) return;
    this.language.disabled = true;
    this.status.textContent = 'Downloading the on-device language pack…';
    let installed;
    try {
      installed = await SpeechEngine.install(session.speechOptions);
    } catch {}
    if (this.session !== session || session.audioFailed) return;
    this.language.disabled = false;
    if (installed) {
      this.language.hidden = true;
      this.startSpeech(session);
    } else {
      this.status.textContent = 'The language pack could not download. Use Next line or try again.';
    }
  }

  startSpeech(session) {
    const failed = (message = 'The browser could not start word recognition.') => {
      if (this.session !== session) return;
      this.releaseSpeech(session);
      this.clearWord();
      this.status.textContent = `Mic on · ${message} Use Next line.`;
    };
    try {
      const recognition = new SpeechEngine();
      session.recognition = recognition;
      recognition.processLocally = true;
      recognition.lang = session.speechOptions.langs[0];
      recognition.continuous = true;
      recognition.interimResults = true;
      const anchors = new Map();
      const start = () => {
        this.status.textContent = 'Mic on · Starting word tracking…';
        recognition.start();
        clearTimeout(session.speechWaiting);
        session.speechWaiting = setTimeout(() => {
          this.status.textContent = 'Mic on · No words received yet. Try reading the large line or use Next line.';
        }, 7000);
      };
      recognition.onstart = () => {
        this.status.textContent = 'Mic on · Word tracking on. Read the large line.';
      };
      recognition.onresult = event => {
        clearTimeout(session.speechWaiting);
        let matched = false;
        for (let i = event.resultIndex; i < event.results.length; i++) {
          if (!anchors.has(i)) anchors.set(i, { line: this.index, word: this.wordIndex });
          const result = event.results[i];
          if (this.follow(result[0].transcript, anchors.get(i))) matched = true;
          if (result.isFinal) anchors.delete(i);
        }
        this.status.textContent = matched ? 'Mic on · Following your words' :
          'Mic on · Words heard. Read the large line or use Next line.';
        for (const index of anchors.keys()) {
          if (index >= event.results.length) anchors.delete(index);
        }
      };
      recognition.onerror = event => {
        const messages = {
          network: 'The browser’s speech service is unavailable.',
          'not-allowed': 'The browser blocked speech recognition.',
          'service-not-allowed': 'The browser blocked its speech service.',
          'audio-capture': 'Speech recognition could not access the mic.',
          'language-not-supported': 'The browser could not recognize the poem’s language.'
        };
        if (event.error !== 'no-speech') failed(messages[event.error]);
      };
      recognition.onend = () => {
        anchors.clear();
        session.speechRetry = setTimeout(() => {
          try { start(); }
          catch { failed('The browser could not restart word recognition.'); }
        }, 380);
      };
      start();
    } catch {
      failed();
    }
  }

  releaseSpeech(session) {
    this.language.hidden = true;
    this.language.disabled = false;
    clearTimeout(session.speechRetry);
    clearTimeout(session.speechWaiting);
    const recognition = session.recognition;
    if (!recognition) return;
    recognition.onstart = recognition.onresult = recognition.onerror = recognition.onend = null;
    recognition.abort();
    session.recognition = null;
  }

  releaseAudio(session) {
    session.audioFailed = true;
    cancelAnimationFrame(session.frame);
    session.source?.disconnect();
    for (const track of session.stream?.getTracks() || []) {
      track.onended = null;
      track.stop();
    }
    if (session.context && session.context.state !== 'closed') {
      session.context.close().catch(() => {});
    }
    this.visualWorld?.setVoice(0);
    this.poem.style.removeProperty('--reading-level');
    this.voice.textContent = '';
  }

  stop() {
    const session = this.session;
    if (!session) return;
    this.session = null;
    this.releaseSpeech(session);
    this.releaseAudio(session);
    this.clearWord();
    this.lines[this.index]?.removeAttribute('aria-current');
    this.index = undefined;
    this.visualWorld?.setLine(-1);
    delete this.poem.dataset.readingPhase;
    delete this.poem.dataset.activeCue;
    this.next.hidden = true;
    this.stage.hidden = true;
    this.stage.replaceChildren();
    this.stageWords = undefined;
    this.label.textContent = 'Read Aloud';
    this.status.textContent = 'Reading mode off.';
  }
}

export function mountReadingMode(poem, visualPlan = visualPlans[poem?.dataset.visualPlan]) {
  if (!poem?.matches('[data-reading-poem]')) return;
  const reading = new ReadingMode(poem, visualPlan);
  return () => {
    reading.stop();
    reading.events.abort();
    reading.controls.remove();
    reading.stage.remove();
  };
}

for (const poem of document.querySelectorAll('[data-reading-poem]')) {
  renderCustomTabs(poem.querySelector('.poem-tabs'));
  mountReadingMode(poem);
}
