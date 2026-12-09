import { customPoemHref, mountCustomTabs, renderPoemText, savePoem } from './custom-poems.js?v=10';
import { publishSharedPoem, sharedPoemsEnabled } from './community-client.js?v=7';
import { poemTheme, poemThemes } from './poem-themes.js';
import { bindCollectionFont } from './collection-font.js';
import { lineAtmosphere, sceneAtmosphere } from './reading-moods.js?v=4';
import { ReadingWaveform } from './reading-waveform.js?v=10';
import { indexReadingLines, matchReadingWindow, readingWords } from './reading-match.js?v=3';

import { mountVisualWorld } from './visual-worlds.js?v=8';
import { visualPlans } from './visual-scenes.js?v=5';

const AudioEngine = window.AudioContext || window.webkitAudioContext;
const SpeechEngine = window.SpeechRecognition || window.webkitSpeechRecognition;
const readingDebug = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname) &&
  new URLSearchParams(location.search).get('readingDebug') === '1';

const poemInlineTags = new Set(['B', 'BR', 'EM', 'I', 'STRONG', 'SUB', 'SUP']);

function copyLineText(source, target) {
  for (const node of source.childNodes) {
    if (node.nodeType === Node.TEXT_NODE) {
      target.append(node.data);
    } else if (node.nodeType === Node.ELEMENT_NODE) {
      const emphasis = poemInlineTags.has(node.tagName) ? document.createElement(node.localName) :
        node.matches('.salsa') ? document.createElement('strong') : target;
      if (emphasis !== target) target.append(emphasis);
      copyLineText(node, emphasis);
    }
  }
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

class ReadingMode {
  constructor(poem, visualPlan) {
    this.poem = poem;
    this.reading = poem.querySelector('.poem-reading');
    this.quiet = document.createElement('div');
    this.quiet.className = 'reading-quiet';
    this.quiet.append(...this.reading.childNodes);
    this.stage = document.createElement('div');
    this.stage.className = 'reading-stage';
    this.stage.hidden = true;
    this.scrollPane = document.createElement('section');
    this.scrollPane.className = 'reading-scroll';
    this.scrollPane.setAttribute('aria-label', 'Poem text');
    this.scrollPane.tabIndex = 0;
    this.scrollPane.append(this.quiet, this.stage);
    this.theater = document.createElement('div');
    this.theater.className = 'reading-theater';
    this.theater.hidden = true;
    this.theater.setAttribute('aria-hidden', 'true');
    this.theater.innerHTML = `
      <div class="reading-atmosphere"></div>
      <div class="reading-visual-stage"><canvas class="reading-waveform"></canvas></div>`;
    this.visualStage = this.theater.querySelector('.reading-visual-stage');
    this.controls = document.createElement('div');
    this.controls.className = 'reading-controls';
    this.controls.innerHTML = `
      <div class="reading-actions">
        <button type="button" data-reading-toggle>
          <span class="reading-mic" aria-hidden="true"></span>
          <span data-reading-label>Read Aloud</span>
        </button>
        <button type="button" data-reading-manual hidden>Follow without mic</button>
        <button type="button" data-reading-previous aria-label="Previous line" hidden>Previous</button>
        <button type="button" data-reading-next aria-label="Next line" hidden>Next</button>
        <button type="button" data-reading-language hidden>Enable word tracking</button>
      </div>
      <p class="reading-progress" hidden></p>`;
    this.progress = this.controls.querySelector('.reading-progress');
    this.feedback = document.createElement('div');
    this.feedback.className = 'reading-status';
    this.feedback.innerHTML = '<span role="status"></span><span data-reading-voice></span>' +
      '<p class="reading-transcript" aria-label="Live transcript"></p>';
    this.reading.before(this.controls);
    this.reading.append(this.scrollPane, this.theater, this.feedback);
    this.poem.classList.add('has-reading-layout');
    this.toggle = this.controls.querySelector('[data-reading-toggle]');
    this.manual = this.controls.querySelector('[data-reading-manual]');
    this.label = this.controls.querySelector('[data-reading-label]');
    this.next = this.controls.querySelector('[data-reading-next]');
    this.previous = this.controls.querySelector('[data-reading-previous]');
    this.language = this.controls.querySelector('[data-reading-language]');
    this.status = this.feedback.querySelector('[role="status"]');
    this.voice = this.feedback.querySelector('[data-reading-voice]');
    this.transcript = this.feedback.querySelector('.reading-transcript');
    this.motion = matchMedia('(prefers-reduced-motion: reduce)');
    this.waveform = new ReadingWaveform(this.theater.querySelector('canvas'), this.motion);
    this.events = new AbortController();
    const options = { signal: this.events.signal };
    if (readingDebug) {
      window.addEventListener('spokenworld:transcript', event => {
        const { text, final = true } = event.detail ?? {};
        if (this.theater.hidden || !this.session || typeof text !== 'string') return;
        const anchor = this.session.debugAnchor ??= { line: this.index, word: this.wordIndex };
        this.follow(text, final, anchor);
        if (final) this.session.debugAnchor = undefined;
      }, options);
    }
    const tabs = poem.querySelectorAll('.poem-tabs a');
    const homeLink = [...tabs].find(tab => tab.matches('[href="index.html"]'));
    if (homeLink) {
      for (const tab of tabs) bindCollectionFont(tab, homeLink, options);
    }
    this.toggle.addEventListener('click', () => this.session ? this.stop() : this.start(), options);
    this.manual.addEventListener('click', () => {
      if (!this.session) {
        this.start(false);
      } else if (this.theater.hidden) {
        this.releaseAudio(this.session);
        this.activate('Mic off');
      }
    }, options);
    this.previous.addEventListener('click', () => this.selectLine(this.index - 1), options);
    this.next.addEventListener('click', () => this.selectLine(this.index + 1), options);
    this.poem.addEventListener('keydown', event => {
      if (event.key === 'Escape' && this.session) {
        event.preventDefault();
        this.stop();
        return;
      }
      if (this.theater.hidden || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey ||
          event.shiftKey || event.target.closest('nav, input, textarea, select')) return;
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      event.preventDefault();
      this.selectLine(this.index + (event.key === 'ArrowRight' ? 1 : -1));
    }, options);
    this.motion.addEventListener('change', () => {
      if (this.motion.matches) {
        this.finishClose?.();
        this.theater.getAnimations().forEach(animation => animation.cancel());
        this.stage.getAnimations({ subtree: true }).forEach(animation => animation.cancel());
        this.waveform.stopIdle();
      } else if (!this.theater.hidden && this.session && (!this.session.analyser || this.session.audioFailed)) {
        this.waveform.startIdle();
      }
      this.waveform.draw();
    }, options);
    this.language.addEventListener('click', () => this.installSpeech(this.session), options);
    window.addEventListener('pagehide', () => this.stop(true), options);
    this.visualWorld = mountVisualWorld(poem, visualPlan, options.signal);
    this.draft = poem.querySelector('[data-poem-draft]');
    if (this.draft) this.mountDraft(options);
  }

  mountDraft(options) {
    const form = this.draft.form;
    const title = form.querySelector('[data-poem-title]');
    const author = form.querySelector('[data-poem-author]');
    const status = form.querySelector('[data-poem-save-status]');
    const preview = this.poem.querySelector('[data-poem-preview]');
    const draftKey = 'collective-poem-draft';
    const titleKey = 'collective-poem-title';
    const authorKey = 'collective-poem-author';
    const themeKey = 'collective-poem-theme';
    const themeOptions = form.querySelector('[data-poem-theme-options]');
    let theme = 'clay';
    try {
      this.draft.value = sessionStorage.getItem(draftKey) || '';
      title.value = sessionStorage.getItem(titleKey) || '';
      author.value = sessionStorage.getItem(authorKey) || '';
      theme = poemTheme(sessionStorage.getItem(themeKey));
    } catch {}
    for (const [value, name] of Object.entries(poemThemes)) {
      const label = document.createElement('label');
      const option = document.createElement('input');
      option.type = 'radio';
      option.name = 'poem-theme';
      option.value = value;
      option.defaultChecked = value === 'clay';
      option.checked = value === theme;
      label.dataset.poemTheme = value;
      label.append(option, name);
      themeOptions.append(label);
    }
    this.poem.dataset.poemTheme = theme;

    const updatePreview = () => {
      const hasPoem = renderPoemText(preview, this.draft.value);
      this.toggle.disabled = !hasPoem;
      this.manual.disabled = !hasPoem;
    };
    updatePreview();
    form.addEventListener('input', event => {
      if (event.target === this.draft) updatePreview();
      if (event.target.name === 'poem-theme') {
        theme = poemTheme(event.target.value);
        this.poem.dataset.poemTheme = theme;
      }
      status.textContent = '';
      try {
        sessionStorage.setItem(draftKey, this.draft.value);
        sessionStorage.setItem(titleKey, title.value);
        sessionStorage.setItem(authorKey, author.value);
        sessionStorage.setItem(themeKey, theme);
      } catch {}
    }, options);

    let saving = false;
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (saving) return;
      const emptyField = [title, author, this.draft].find(field => !field.value.trim());
      if (emptyField) {
        status.textContent = 'Enter a title, author name, and poem.';
        emptyField.focus();
        return;
      }
      const text = this.draft.value;
      const selectedTheme = poemTheme(new FormData(form).get('poem-theme'));
      const shared = sharedPoemsEnabled;
      let id;
      saving = true;
      try {
        id = shared ? await publishSharedPoem(title.value.trim(), text, author.value.trim(), selectedTheme)
          : savePoem(title.value.trim(), text, author.value.trim(), selectedTheme);
      } catch (error) {
        status.textContent = shared ? error.message : 'This browser could not save the poem. Your draft is still here.';
        return;
      } finally {
        saving = false;
      }
      if (options.signal.aborted) return;
      form.reset();
      theme = 'clay';
      this.poem.dataset.poemTheme = theme;
      updatePreview();
      try {
        sessionStorage.removeItem(draftKey);
        sessionStorage.removeItem(titleKey);
        sessionStorage.removeItem(authorKey);
        sessionStorage.removeItem(themeKey);
      } catch {}
      const saved = new CustomEvent('collective:poem-saved', {
        detail: { id, shared }, bubbles: true, cancelable: true
      });
      if (form.dispatchEvent(saved)) location.assign(customPoemHref(id, shared));
    }, options);
  }

  async start(useMicrophone = true) {
    if (this.finishClose || this.session) return;
    this.lines = [...this.poem.querySelectorAll('[data-reading-line]')];
    if (!this.lines.length) return;
    this.visualWorld?.setLines(this.lines);
    this.lineText = this.lines.map(line => line.textContent);
    this.lineWords = indexReadingLines(this.lineText.map(readingWords));
    const session = { level: 0, speaking: false, quietTop: this.scrollPane.scrollTop };
    this.session = session;
    this.returnFocus = this.toggle;
    if (!useMicrophone) {
      this.activate('Mic off');
      return;
    }
    this.manual.hidden = false;
    this.label.textContent = 'Cancel';
    this.status.textContent = 'Waiting for microphone permission…';

    if (!navigator.mediaDevices?.getUserMedia || !AudioEngine) {
      this.activate('Mic unavailable');
      return;
    }

    try {
      // Resume from the button gesture for browsers with audio autoplay restrictions.
      session.context = new AudioEngine();
      const resumed = session.context.resume();
      await Promise.all([resumed, navigator.mediaDevices.getUserMedia({ audio: { noiseSuppression: true } }).then(stream => {
        if (this.session === session && !session.audioFailed) session.stream = stream;
        else stream.getTracks().forEach(track => track.stop());
      })]);
      if (this.session !== session || session.audioFailed) return;

      const source = session.context.createMediaStreamSource(session.stream);
      session.analyser = session.context.createAnalyser();
      session.analyser.fftSize = 2048;
      session.analyser.minDecibels = -85;
      session.analyser.maxDecibels = -18;
      session.analyser.smoothingTimeConstant = 0.54;
      session.samples = new Float32Array(session.analyser.fftSize);
      session.spectrum = new Uint8Array(session.analyser.frequencyBinCount);
      session.binHz = session.context.sampleRate / session.analyser.fftSize;
      source.connect(session.analyser);
      session.source = source;
      for (const track of session.stream.getAudioTracks()) {
        track.onended = () => {
          this.releaseAudio(session);
          this.releaseSpeech(session);
          this.clearWord();
          this.waveform.startIdle();
          this.status.textContent = 'Mic disconnected';
        };
      }
      this.activate('Mic on');
      this.voice.textContent = ' — Waiting for voice';
      this.prepareSpeech(session);
      session.frame = requestAnimationFrame(time => this.updateAudio(session, time));
    } catch (error) {
      if (this.session !== session || session.audioFailed) return;
      this.releaseAudio(session);
      this.activate(error.name === 'NotAllowedError' ? 'Mic access denied' : 'Mic unavailable');
    }
  }

  activate(message) {
    this.poem.dataset.readingPhase = 'active';
    this.label.textContent = 'Quiet Reading';
    this.status.textContent = message;
    this.manual.hidden = true;
    this.next.hidden = false;
    this.previous.hidden = false;
    this.progress.hidden = false;
    this.previousMood = undefined;
    this.waveform.reset();
    this.quiet.hidden = true;
    this.stage.hidden = false;
    this.theater.hidden = false;
    this.visualWorld?.moveTo(this.visualStage);
    this.toggle.focus({ preventScroll: true });
    this.selectLine(0);
    this.waveform.draw();
    if (!this.session.analyser || this.session.audioFailed) this.waveform.startIdle();
    if (!this.motion.matches) this.animateTheater(true);
  }

  selectLine(index, automatic = false) {
    if (!this.session || !Number.isInteger(index) || index < 0 || index >= this.lines.length || index === this.index) return;
    this.clearWord();
    if (!automatic) {
      this.session.resetAnchors?.();
      this.session.pendingMatch = undefined;
      this.session.history = [];
      this.session.debugAnchor = undefined;
    }
    this.index = index;
    const emphasis = this.visualWorld?.setLine(index) ?? 0;
    const line = this.lines[index];
    this.poem.dataset.activeCue = line.closest('[data-reading-cue]')?.dataset.readingCue || '';
    this.previous.setAttribute('aria-disabled', String(index === 0));
    this.next.setAttribute('aria-disabled', String(index === this.lines.length - 1));
    this.progress.textContent = `Line ${index + 1} of ${this.lines.length}`;
    const { palette, previous } = lineAtmosphere(this.lineText[index], this.previousMood);
    this.previousMood = previous;
    this.theater.style.setProperty('--reading-emphasis', emphasis);
    this.waveform.setEmphasis(emphasis);
    this.applyAtmosphere(palette);
    this.renderStage();
  }

  applyAtmosphere(linePalette) {
    const palette = sceneAtmosphere(linePalette, this.visualWorld?.palette);
    this.theater.style.setProperty('--reading-color-a', palette.colors[0]);
    this.theater.style.setProperty('--reading-color-b', palette.colors[1]);
    this.theater.style.setProperty('--reading-light', palette.colors[2]);
    this.theater.style.setProperty('--reading-accent', palette.colors[3]);
    this.waveform.setPalette(palette);
    if (this.motion.matches) this.waveform.draw();
  }

  renderStage() {
    const animate = !this.motion.matches;
    const previous = new Map([...this.stage.querySelectorAll('[data-stage-line]')].map(line => [
      Number(line.dataset.stageLine), {
        line,
        top: animate ? line.getBoundingClientRect().top : 0,
        size: animate ? parseFloat(getComputedStyle(line).fontSize) : 0
      }
    ]));
    const text = document.createDocumentFragment();
    let previousGroup;
    let stanza;
    let active;
    for (let index = Math.max(0, this.index - 1); index < Math.min(this.lines.length, this.index + 4); index++) {
      const source = this.lines[index];
      const group = source.closest('p, blockquote, li, h2, h3, h4') ?? source.parentElement;
      if (group !== previousGroup) {
        const printedMarker = group.previousElementSibling;
        if (printedMarker?.matches('.stanza-number') &&
            (index === 0 || !group.contains(this.lines[index - 1]))) {
          const marker = document.createElement('h2');
          marker.className = 'reading-stanza-marker';
          marker.textContent = printedMarker.textContent;
          text.append(marker);
        }
        stanza = document.createElement('p');
        stanza.className = 'reading-stanza';
        text.append(stanza);
        previousGroup = group;
      }
      const line = previous.get(index)?.line ?? this.createStageLine(source, index);
      const position = index - this.index;
      line.dataset.readingPosition = position;
      if (position === 0) {
        line.setAttribute('aria-current', 'true');
        active = line;
      } else {
        line.removeAttribute('aria-current');
      }
      stanza.append(line, ' ');
    }
    this.stage.replaceChildren(text);
    this.stageWords = [...active.querySelectorAll('[data-reading-word]')];
    this.scrollPane.scrollTop = 0;
    if (!animate || !previous.size) return;
    const easing = getComputedStyle(this.stage).getPropertyValue('--zine-ease').trim();
    const transitions = [...this.stage.querySelectorAll('[data-stage-line]')].map(line => {
      line.getAnimations().filter(animation => animation.id === 'reading-line-shift')
        .forEach(animation => animation.cancel());
      const old = previous.get(Number(line.dataset.stageLine));
      if (!old) return { line, from: { opacity: 0, translate: '0 12px' } };
      const offset = Math.max(-84, Math.min(84, old.top - line.getBoundingClientRect().top));
      const scale = Math.max(0.84, Math.min(1.12, old.size / parseFloat(getComputedStyle(line).fontSize)));
      return { line, from: { translate: `0 ${offset}px`, scale } };
    });
    for (const { line, from } of transitions) {
      const animation = line.animate([from, { translate: 'none', scale: 1 }], { duration: 430, easing });
      animation.id = 'reading-line-shift';
    }
  }

  createStageLine(source, index) {
    const line = document.createElement('span');
    line.dataset.stageLine = index;
    const length = this.lineText[index].length;
    if (length > 88) line.dataset.longLine = '';
    if (length > 190) line.dataset.extraLongLine = '';
    if (source.matches('.indent-2')) line.dataset.indent = '2';
    else if (source.matches('.indent-1, .indent') || source.querySelector('.indent')) line.dataset.indent = '1';
    if (source.closest('h2, h3, .rhythm') || source.matches('.gift-ending, .bloom')) {
      line.dataset.readingDisplay = '';
    }
    copyLineText(source, line);
    wordSpans(line);
    return line;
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
    const floor = session.noiseFloor ?? 0.005;
    const floorRate = rms < floor ? 450 : 3800;
    session.noiseFloor = floor + (Math.min(rms, 0.032) - floor) * (1 - Math.exp(-elapsed / floorRate));
    const gate = Math.max(session.speaking ? 0.009 : 0.015, floor * (session.speaking ? 1.32 : 1.65));
    if (rms > gate) session.lastVoice = time;
    const speaking = time - (session.lastVoice ?? -Infinity) < 280;
    if (speaking !== session.speaking) {
      session.speaking = speaking;
      this.voice.textContent = speaking ? ' — Voice detected' : ' — Waiting for voice';
    }
    const target = speaking ? Math.min(1, Math.max(0, (rms - Math.max(0.007, floor)) * 8)) : 0;
    const response = target > session.level ? 90 : 420;
    session.level += (target - session.level) * (1 - Math.exp(-elapsed / response));
    this.visualWorld?.setVoice(session.level);
    this.theater.style.setProperty('--reading-level', this.motion.matches ? '0' : session.level.toFixed(3));
    if (!this.motion.matches && time - (session.lastWaveFrame ?? -Infinity) >= 30) {
      const waveElapsed = Math.min(100, time - (session.lastWaveFrame ?? time - 32));
      session.lastWaveFrame = time;
      session.analyser.getByteFrequencyData(session.spectrum);
      this.waveform.update(session.spectrum, session.level, waveElapsed, session.binHz);
    }
    session.frame = requestAnimationFrame(nextTime => this.updateAudio(session, nextTime));
  }

  clearWord() {
    this.stageWords?.[this.wordIndex]?.removeAttribute('data-current-word');
    this.wordIndex = -1;
  }

  follow(transcript, final, anchor) {
    if (anchor.stale || !this.session) return false;
    const session = this.session;
    const words = readingWords(transcript).slice(-30);
    const normalized = words.join(' ');
    if (!normalized || normalized === anchor.accepted) return false;
    const activeLine = this.index;
    const { current, local, forward, margin, recovery, precise } = matchReadingWindow(
      normalized, this.lineWords, activeLine, this.wordIndex, anchor.line === activeLine ? anchor.word : -1,
      session.history
    );
    let match = current;
    let reason = current ? 'Hold: current line matched' : 'Hold: insufficient or ambiguous evidence';
    const laterFragment = precise && precise.line > forward?.line && precise.heardAt >= forward.heardAt + 2;
    const nearby = !laterFragment && forward &&
      (forward.line === activeLine + 1 || forward.meaningful >= 3 && margin >= 1.35);
    const recovered = recovery?.margin >= 1.35 && (!precise || recovery.line >= precise.line);
    const kind = nearby ? 'local' : recovered ? 'recovery' : 'short match';
    const candidate = nearby ? forward : recovered ? recovery : precise;
    if (candidate) {
      const pending = session.pendingMatch;
      const repeatedPosition = pending?.line === candidate.line && pending.kind === kind;
      const revisions = repeatedPosition ? pending.revisions + Number(normalized !== pending.transcript) : 1;
      session.pendingMatch = { line: candidate.line, kind, revisions, transcript: normalized };
      const strongFinal = final && (nearby || candidate.distinct >= 4 && candidate.margin >= 1.65 ||
        candidate.rare >= 2 && candidate.phrase >= 3 && candidate.margin >= 1.65);
      const exactFragment = kind === 'short match' || precise?.line === candidate.line;
      if (exactFragment || strongFinal || revisions >= 2) {
        this.selectLine(candidate.line, true);
        session.pendingMatch = undefined;
        session.history = [];
        anchor.accepted = normalized;
        match = candidate;
        reason = `Advance: ${kind}, ${exactFragment ? 'unambiguous exact words' : strongFinal ? 'strong final' : 'confirmed revisions'}`;
      } else {
        reason = `Hold: waiting for more ${kind} evidence`;
      }
    } else {
      session.pendingMatch = undefined;
    }
    if (final && this.index === activeLine && !current?.ends) {
      session.history = [...(session.history ?? []), ...words].slice(-14);
    } else if (final && this.index === activeLine) {
      session.history = [];
    }
    if (match && match.word !== this.wordIndex) {
      this.clearWord();
      this.wordIndex = match.word;
      this.stageWords[match.word]?.setAttribute('data-current-word', '');
    }
    if (readingDebug) {
      const describe = (value, confidence = value?.margin) => value &&
        ({ line: value.line + 1, score: Number(value.rank.toFixed(2)), margin: Number(confidence?.toFixed(2)) });
      console.debug('[Spoken Worlds]', { transcript, activeLine: activeLine + 1, local: describe(local),
        current: describe(current), recovery: describe(recovery), short: describe(precise),
        reason, resultingLine: this.index + 1 });
    }
    return Boolean(match);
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
      this.transcript.textContent = 'Enable word tracking for live captions.';
    } else {
      this.transcript.textContent = 'Live captions unavailable.';
    }
  }

  async installSpeech(session) {
    if (!session || session.audioFailed) return;
    this.language.disabled = true;
    this.transcript.textContent = 'Downloading language pack…';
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
      this.transcript.textContent = 'Language pack unavailable.';
    }
  }

  startSpeech(session) {
    this.transcript.textContent = '';
    const failed = () => {
      if (this.session !== session) return;
      this.releaseSpeech(session);
      this.clearWord();
      this.transcript.textContent = 'Live captions unavailable.';
    };
    try {
      const recognition = new SpeechEngine();
      session.recognition = recognition;
      recognition.processLocally = true;
      recognition.lang = session.speechOptions.langs[0];
      recognition.continuous = true;
      recognition.interimResults = true;
      const anchors = new Map();
      session.resetAnchors = () => {
        for (const anchor of anchors.values()) anchor.stale = true;
      };
      const start = () => recognition.start(session.stream.getAudioTracks()[0]);
      recognition.onresult = event => {
        const spoken = Array.from(event.results).slice(-3).map(result => result[0].transcript).join(' ').trim();
        this.transcript.textContent = spoken.split(/\s+/).slice(-20).join(' ');
        for (let i = event.resultIndex; i < event.results.length; i++) {
          if (!anchors.has(i)) anchors.set(i, { line: this.index, word: this.wordIndex });
          const result = event.results[i];
          this.follow(result[0].transcript, result.isFinal, anchors.get(i));
          if (result.isFinal) anchors.delete(i);
        }
        for (const index of anchors.keys()) {
          if (index >= event.results.length) anchors.delete(index);
        }
      };
      recognition.onerror = event => {
        if (event.error !== 'no-speech') failed();
      };
      recognition.onend = () => {
        anchors.clear();
        session.pendingMatch = undefined;
        session.history = [];
        session.speechRetry = setTimeout(() => {
          try { start(); }
          catch { failed(); }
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
    session.resetAnchors = undefined;
    clearTimeout(session.speechRetry);
    const recognition = session.recognition;
    if (!recognition) return;
    recognition.onresult = recognition.onerror = recognition.onend = null;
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
    this.theater.style.removeProperty('--reading-level');
    this.voice.textContent = '';
    this.transcript.textContent = '';
  }

  animateTheater(entering) {
    const opacity = entering ? 0 : Number(getComputedStyle(this.theater).opacity);
    this.theater.getAnimations().filter(animation => animation.effect?.target === this.theater &&
      animation.id === 'read-mode-fade').forEach(animation => animation.cancel());
    const animation = this.theater.animate([{ opacity }, { opacity: entering ? 1 : 0 }], {
      duration: entering ? 510 : 360,
      easing: getComputedStyle(this.theater).getPropertyValue('--zine-ease').trim(),
      fill: 'both'
    });
    animation.id = 'read-mode-fade';
    return animation;
  }

  stop(immediate = false) {
    const session = this.session;
    if (!session) {
      if (immediate) this.finishClose?.();
      return;
    }
    this.session = null;
    this.releaseSpeech(session);
    this.releaseAudio(session);
    this.waveform.stopIdle();
    this.clearWord();
    const returnLine = this.index > 0 ? this.lines[this.index] : undefined;
    this.index = undefined;
    const wasOpen = !this.theater.hidden;
    delete this.poem.dataset.readingPhase;
    delete this.poem.dataset.activeCue;
    this.next.hidden = true;
    this.previous.hidden = true;
    this.progress.hidden = true;
    this.manual.hidden = true;
    this.label.textContent = 'Read Aloud';
    this.status.textContent = '';
    if (wasOpen) {
      this.stage.hidden = true;
      this.quiet.hidden = false;
      this.scrollPane.scrollTop = session.quietTop;
      if (returnLine && !immediate) {
        const pane = this.scrollPane.getBoundingClientRect();
        const rect = returnLine.getBoundingClientRect();
        if (rect.top < pane.top || rect.bottom > pane.bottom) {
          this.scrollPane.scrollTop += rect.top - pane.top - Math.min(120, pane.height * 0.27);
        }
      }
      if (!immediate) this.returnFocus.focus({ preventScroll: true });
    }
    const finish = () => {
      if (this.finishClose !== finish) return;
      this.finishClose = undefined;
      this.theater.hidden = true;
      this.waveform.reset();
      this.visualWorld?.setLine(-1);
      this.stage.replaceChildren();
      this.stageWords = undefined;
    };
    this.finishClose = finish;
    if (!wasOpen || immediate || this.motion.matches) finish();
    else {
      const animation = this.animateTheater(false);
      animation.finished.then(() => {
        finish();
        animation.cancel();
      }, finish);
    }
  }
}

export function mountReadingMode(poem, visualPlan = visualPlans[poem?.dataset.visualPlan]) {
  if (!poem?.matches('[data-reading-poem]')) return;
  const reading = new ReadingMode(poem, visualPlan);
  return () => {
    reading.stop(true);
    reading.events.abort();
    reading.controls.remove();
    reading.waveform.dispose();
    reading.theater.remove();
    reading.feedback.remove();
    reading.scrollPane.before(...reading.quiet.childNodes);
    reading.scrollPane.remove();
    reading.poem.classList.remove('has-reading-layout');
  };
}

for (const poem of document.querySelectorAll('[data-reading-poem]')) {
  mountCustomTabs(poem.querySelector('.poem-tabs'));
  mountReadingMode(poem);
}
