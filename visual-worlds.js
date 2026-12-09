import { visualMotifs } from './visual-motifs.js?v=5';
import { buildVisualScore, visualEventAt } from './visual-scenes.js?v=5';

const clamp = value => Math.max(0, Math.min(1, value));
const ease = (value, transition) => transition === 'linear' ? value : value * value * (3 - 2 * value);

function prepareCanvas(canvas, ctx) {
  const scale = Math.min(devicePixelRatio || 1, 1.5);
  const width = Math.round(canvas.clientWidth * scale);
  const height = Math.round(canvas.clientHeight * scale);
  if (!width || !height || !ctx) return false;
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
  ctx.setTransform(width, 0, 0, height, 0, 0);
  ctx.clearRect(0, 0, 1, 1);
  return true;
}

class VisualRenderer {
  constructor(poem) {
    this.scenes = [];
    this.layer = document.createElement('div');
    this.layer.className = 'visual-world';
    this.layer.setAttribute('aria-hidden', 'true');
    this.canvas = document.createElement('canvas');
    this.context = this.canvas.getContext('2d');
    if (!this.context) return;
    this.foreground = document.createElement('canvas');
    this.foreground.className = 'visual-world-foreground';
    this.foreground.setAttribute('aria-hidden', 'true');
    this.foreground.hidden = true;
    this.foregroundContext = this.foreground.getContext('2d');
    this.layer.append(this.canvas);
    this.moveTo(poem);
    this.motion = matchMedia('(prefers-reduced-motion: reduce)');
    this.events = new AbortController();
    const options = { signal: this.events.signal };
    this.motion.addEventListener('change', () => this.refresh(), options);
    document.addEventListener('visibilitychange', () => this.refresh(), options);
    this.resize = new ResizeObserver(() => this.requestDraw());
    this.resize.observe(this.canvas);
    this.resize.observe(this.foreground);
    this.target = -1;
    this.level = 0;
    this.layers = new Map();
  }

  moveTo(container) {
    container.prepend(this.layer, this.foreground);
  }

  show(index) {
    if (index === this.target) return;
    const now = performance.now();
    // Start from the visible blend when a new cue interrupts a transition.
    this.updateMix(now);
    for (const layer of this.layers.values()) layer.from = layer.weight;
    if (index >= 0 && !this.layers.has(index)) {
      this.layers.set(index, { from: 0, weight: 0, entered: now, painted: now, time: 0 });
    }
    this.transitionStart = now;
    this.transitionScene = this.scenes[index] ?? this.scenes[this.target];
    this.target = index;
    this.requestDraw();
  }

  setEvent(cue) {
    clearTimeout(this.eventTimer);
    this.event = cue ? { cue, entered: performance.now() } : undefined;
    this.foreground.hidden = !cue;
    if (cue) {
      this.eventTimer = setTimeout(() => {
        this.event = undefined;
        this.foreground.hidden = true;
        this.requestDraw();
      }, cue.duration);
    }
    this.requestDraw();
  }

  updateMix(now) {
    const duration = this.transitionScene?.transition ?? 800;
    const progress = this.motion.matches || duration <= 0 ? 1 :
      clamp((now - this.transitionStart) / duration);
    const mix = ease(progress, this.transitionScene?.easing);
    for (const [index, layer] of this.layers) {
      layer.weight = layer.from + (Number(index === this.target) - layer.from) * mix;
      if (progress === 1 && index !== this.target) this.layers.delete(index);
    }
  }

  refresh() {
    cancelAnimationFrame(this.frame);
    this.frame = undefined;
    this.requestDraw();
  }

  requestDraw() {
    if (!this.frame && !document.hidden) {
      this.frame = requestAnimationFrame(now => this.draw(now));
    }
  }

  draw(now) {
    this.frame = undefined;
    const reduced = this.motion.matches;
    if (!reduced && now - this.lastPaint < 31) {
      this.requestDraw();
      return;
    }
    this.lastPaint = now;
    this.updateMix(now);
    const ctx = this.context;
    if (!prepareCanvas(this.canvas, ctx)) return;

    for (const [index, layer] of this.layers) {
      if (layer.weight < 0.002) continue;
      const scene = this.scenes[index];
      const elapsed = now - layer.entered;
      const voice = reduced ? 0 : this.level * (scene.voiceSensitivity ?? 0);
      layer.time += Math.min(100, now - layer.painted) / 1000 * (scene.motion ?? 0.35) * (1 + voice);
      layer.painted = now;
      const time = reduced ? 0 : layer.time;
      for (const motif of scene.motifs) {
        if (!Object.hasOwn(visualMotifs, motif.type)) continue;
        // An explicit motif duration controls its entrance within the scene.
        const duration = motif.duration ?? 1800;
        const age = reduced || duration <= 0 ? 1 : ease(clamp(elapsed / duration), motif.transition);
        ctx.save();
        ctx.globalAlpha = layer.weight * (motif.duration == null ? 1 : age) * clamp((motif.intensity ?? 0.5) * (1 + voice));
        visualMotifs[motif.type](ctx, motif.palette ?? scene.palette, time, age);
        ctx.restore();
      }
    }
    const event = this.event;
    const foreground = this.foregroundContext;
    if (event && prepareCanvas(this.foreground, foreground)) {
      const { cue } = event;
      const elapsed = now - event.entered;
      const fade = cue.transition ?? 650;
      const age = reduced ? cue.still ?? 0.42 : clamp(elapsed / cue.duration);
      const envelope = reduced ? 0.85 :
        ease(clamp(elapsed / fade)) * ease(clamp((cue.duration - elapsed) / fade));
      if (Object.hasOwn(visualMotifs, cue.motif.type)) {
        foreground.save();
        foreground.globalAlpha = clamp(envelope * (cue.motif.intensity ?? 0.7) *
          (1 + (reduced ? 0 : this.level * (cue.voiceSensitivity ?? 0))));
        visualMotifs[cue.motif.type](foreground, cue.palette, reduced ? 0 : elapsed / 1000 * (cue.motion ?? 1), age);
        foreground.restore();
      }
    }
    if (!reduced && (this.layers.size || this.event)) this.requestDraw();
  }

  dispose() {
    this.events.abort();
    this.resize.disconnect();
    cancelAnimationFrame(this.frame);
    clearTimeout(this.eventTimer);
    this.layer.remove();
    this.foreground.remove();
  }
}

export function mountVisualWorld(poem, plan, signal) {
  const renderer = new VisualRenderer(poem);
  if (!renderer.context) return;

  let score;
  let previous = -1;
  const played = new Set();
  signal.addEventListener('abort', () => renderer.dispose(), { once: true });

  return {
    get palette() { return renderer.scenes[renderer.target]?.palette; },
    moveTo(container) { renderer.moveTo(container); },
    setLines(lines) {
      score = buildVisualScore(lines, plan);
      previous = -1;
      played.clear();
      renderer.layers.clear();
      renderer.target = -1;
      renderer.scenes = score.scenes;
      renderer.setEvent(undefined);
    },
    setLine(index) {
      if (!score) return 0;
      const scene = score.scenes.findLastIndex(cue => cue.line <= index);
      renderer.show(scene);
      const event = index < 0 ? undefined : visualEventAt(score.events, index, previous, played);
      if (event) {
        played.add(event);
        renderer.setEvent(event);
      } else if (index < 0) {
        renderer.setEvent(undefined);
      }
      previous = index;
      const cue = score.scenes[scene];
      return cue?.line === index ? clamp(cue.emphasis ?? 0) : 0;
    },
    setVoice(value) { renderer.level = value; }
  };
}
